"""Generate offline question explanations with the DeepSeek API.

The API key is read from the local deepseek.local.json file or
DEEPSEEK_API_KEY and is never put in the mini program.
The script writes a checkpoint after every successful question, so it can be
stopped and resumed without regenerating completed explanations.
"""

import argparse
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path


SYSTEM_PROMPT = """你是一名严谨的人民币反假货币培训讲师。
请根据题目、选项和给定标准答案生成中文题目解析。
你的任务不是重新答题，而是解释为什么“给定标准答案”成立。
法规制度类题目必须严格围绕题干、选项和标准答案解释；不要自行补充题干未给出的条款号、日期、比例、历史背景或职责范围。
不要为了证明答案而写出与选项、标准答案或同一题干事实冲突的内容。"""


def load_knowledge(path):
    if not path or not str(path) or not path.exists() or not path.is_file():
        return []
    value = json.loads(path.read_text(encoding="utf-8"))
    return value if isinstance(value, list) else []


def retrieve_knowledge(item, cards, limit=3):
    text = item.get("question", "") + " " + " ".join(x.get("text", "") for x in item.get("options", []))
    ranked = []
    for card in cards:
        score = sum(1 for term in card.get("terms", []) if term and term in text)
        if score:
            ranked.append((score, card))
    return [card for _, card in sorted(ranked, key=lambda x: (-x[0], x[1].get("id", "")))[:limit]]


def build_prompt(item, knowledge=None, structured=False):
    options = "\n".join(f"{x['key']}. {x['text']}" for x in item.get("options", []))
    answer = "、".join(item.get("answer", []))
    cards = knowledge or []
    card_text = "\n".join(f"- {x.get('title')}: {x.get('content')}" for x in cards) or "（没有匹配的知识卡，不要自行补充术语定义）"
    output = '{"summary":"...","evidence":["..."] ,"knowledge":[]}' if structured else '{"explanation":"..."}'
    structured_requirements = """
10. 如果输出 summary，只在其中说明一次答案，不要重复“标准答案成立”“因此选X”“答案为X”。
11. evidence 最多 2 条，每条只写一个关键事实；没有必要时可以为空。
12. knowledge 只能从下面给出的知识卡中选择，最多 2 条；题目不需要术语解释时返回空数组。
13. knowledge 数组中的每项必须包含 term 和 content，不得自行编造知识卡。

可用知识卡：
""" + card_text if structured else ""
    return f"""请解析下面这道题，并严格返回一个 JSON 对象，不要 Markdown，不要额外文字：
{output}

题型：{item.get("type", "")}
题目：{item.get("question", "")}
选项：
{options or "（判断题，无选项）"}
标准答案：{answer}

写作要求：
1. 核心解析控制在 40-100 个汉字，语言准确、简洁、适合手机阅读。
2. 先说明给定标准答案为什么成立，再指出关键错误选项的具体错点。
3. 多选题必须说明每个正确选项成立；判断题必须指出题干中正确或错误的关键词。
4. 如果错误选项错在审批主体、适用范围、概念层级、是否重复题干、是否绝对化，必须明确写出具体错点。
5. 不要使用“通常、一般、可能、基本、常见”等模糊词替代明确规则。
6. 不要扩大主体职责，例如不要把“管理、负责销毁”写成“负责收缴”等更宽职责。
7. 不要把“标准答案”机械改写成一句话，不要输出无法从题目判断的内容。
8. 如果给定标准答案与某个选项的字面含义明显冲突，不要强行编造理由；请明确指出“该题标准答案或题目表述可能存在争议”，并说明冲突的具体位置。
9. 不要使用 Markdown 标题、项目符号或 HTML。
{structured_requirements}"""


def parse_explanation(content):
    """Accept strict JSON, fenced JSON, or a short preamble around JSON."""
    text = str(content or "").strip()
    if not text:
        raise ValueError("empty model response")
    candidates = [text]
    if "```" in text:
        candidates.extend(
            block.strip()
            for block in text.split("```")
            if block.strip() and not block.strip().lower().startswith("json")
        )
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        candidates.append(text[start : end + 1])
    last_error = None
    for candidate in candidates:
        try:
            result = json.loads(candidate)
            explanation = str(result.get("explanation", "")).strip()
            if explanation:
                return explanation
        except (json.JSONDecodeError, AttributeError) as error:
            last_error = error
    # DeepSeek can occasionally truncate the closing quote/braces while still
    # returning the complete explanation text. Preserve that usable text.
    match = re.search(r'"explanation"\s*:\s*"([\s\S]+)', text)
    if match:
        explanation = match.group(1).replace('\\"', '"').replace("\\n", "\n").strip()
        if explanation:
            return explanation
    raise ValueError(f"invalid JSON response: {text[:160]}") from last_error


def parse_result(content, structured=False):
    if not structured:
        return {"explanation": parse_explanation(content)}
    text = str(content or "").strip()
    candidates = [text]
    start, end = text.find("{"), text.rfind("}")
    if start >= 0 and end > start:
        candidates.append(text[start : end + 1])
    for candidate in candidates:
        try:
            result = json.loads(candidate)
            summary = str(result.get("summary", "")).strip()
            evidence = result.get("evidence", [])
            knowledge = result.get("knowledge", [])
            if summary and isinstance(evidence, list) and isinstance(knowledge, list):
                return {"explanation": summary, "explanationData": {"summary": summary, "evidence": evidence[:2], "knowledge": knowledge[:2]}}
        except (json.JSONDecodeError, AttributeError):
            continue
    raise ValueError(f"invalid structured response: {text[:160]}")


def call_api(api_key, model, item, knowledge=None, structured=False):
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_prompt(item, knowledge, structured)},
        ],
        "response_format": {"type": "json_object"},
        "thinking": {"type": "disabled"},
        "max_tokens": 768,
        "temperature": 0.2,
    }
    request = urllib.request.Request(
        "https://api.deepseek.com/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        body = json.loads(response.read().decode("utf-8"))
    if not isinstance(body, dict) or not body.get("choices"):
        detail = body.get("error") if isinstance(body, dict) else body
        raise ValueError(f"DeepSeek returned no choices: {detail}")
    content = body["choices"][0]["message"].get("content")
    return parse_result(content, structured)


def write_bundle(questions, output_dir):
    output_dir.mkdir(parents=True, exist_ok=True)
    for old in output_dir.glob("questions-*.js"):
        old.unlink()
    for start in range(0, len(questions), 200):
        chunk = questions[start : start + 200]
        target = output_dir / f"questions-{start // 200}.js"
        target.write_text(
            "module.exports = " + json.dumps(chunk, ensure_ascii=False, separators=(",", ":")) + ";\n",
            encoding="utf-8",
        )


def load_config():
    config_path = Path("deepseek.local.json")
    if config_path.exists():
        try:
            config = json.loads(config_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise SystemExit(f"deepseek.local.json 不是有效 JSON：{error}")
        api_key = str(config.get("api_key", "")).strip()
        model = str(config.get("model", "")).strip()
        if api_key and not api_key.startswith("把你的"):
            return api_key, model
    return os.getenv("DEEPSEEK_API_KEY", "").strip(), os.getenv("DEEPSEEK_MODEL", "").strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="data/questions.json")
    parser.add_argument("--output-dir", default="miniprogram/data")
    parser.add_argument("--model", default="")
    parser.add_argument("--ids", default="", help="comma-separated question ids to regenerate")
    parser.add_argument("--chapter", default="", help="only process questions in this chapter")
    parser.add_argument("--knowledge", default="", help="审计通过的知识卡 JSON；不传则不注入知识卡")
    parser.add_argument("--structured", action="store_true", help="write summary/evidence/knowledge fields")
    parser.add_argument("--overwrite", action="store_true", help="regenerate even when explanation exists")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--delay", type=float, default=0.2)
    args = parser.parse_args()

    config_key, config_model = load_config()
    api_key = config_key
    if not api_key:
        raise SystemExit("请先在 deepseek.local.json 中填写 api_key，或设置 DEEPSEEK_API_KEY 环境变量")
    model = args.model or config_model or "deepseek-v4-flash"

    input_path = Path(args.input)
    questions = json.loads(input_path.read_text(encoding="utf-8"))
    ids = [x.strip() for x in args.ids.split(",") if x.strip()]
    if ids:
        wanted = set(ids)
        pending = [q for q in questions if q.get("id") in wanted]
    elif args.overwrite:
        pending = questions[:]
    else:
        pending = [q for q in questions if not str(q.get("explanation", "")).strip()]
    if args.chapter:
        pending = [q for q in pending if q.get("chapter") == args.chapter]
    if args.limit:
        pending = pending[: args.limit]
    cards = load_knowledge(Path(args.knowledge))
    print(f"待生成 {len(pending)} 道，模型：{model}，知识卡：{len(cards)}，结构化：{args.structured}")

    for index, item in enumerate(pending, 1):
        try:
            result = call_api(api_key, model, item, retrieve_knowledge(item, cards), args.structured)
            item["explanation"] = result["explanation"]
            item["meta"] = {
                **(item.get("meta") or {}),
                "explanationSource": "ai",
            }
            if args.structured:
                item["explanationData"] = result["explanationData"]
            input_path.write_text(json.dumps(questions, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            write_bundle(questions, Path(args.output_dir))
            print(f"[{index}/{len(pending)}] {item['id']} 完成")
        except (urllib.error.HTTPError, urllib.error.URLError, KeyError, ValueError, json.JSONDecodeError) as error:
            print(f"[{index}/{len(pending)}] {item['id']} 失败：{error}")
            continue
        time.sleep(args.delay)


if __name__ == "__main__":
    main()
