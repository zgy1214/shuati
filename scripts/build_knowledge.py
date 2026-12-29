"""Build a draft glossary from a question subset with an AI agent."""
import argparse
import json
import urllib.error
import urllib.request
from pathlib import Path

SYSTEM_PROMPT = """你是题库知识工程师。你的任务是从给定题目中抽取可复用的人民币防伪知识卡，而不是解答题目。只能归纳题目中明确出现的概念、区别和版别事实；不能编造题目没有提供的数字、位置、颜色或法规结论。如果题目之间冲突，不生成该知识卡。"""

def load_config():
    config = json.loads(Path("deepseek.local.json").read_text(encoding="utf-8"))
    return str(config.get("api_key", "")).strip(), str(config.get("model", "deepseek-flash")).strip()

def build_prompt(questions):
    rows = [{"id": q["id"], "section": q.get("section", ""), "type": q.get("type", ""), "question": q.get("question", ""), "options": q.get("options", []), "answer": q.get("answer", [])} for q in questions]
    return """从以下题目中建立候选知识卡，严格返回 JSON，不要 Markdown：
{"cards":[{"id":"稳定英文短名","terms":["术语"],"title":"术语名称","content":"可核验的简短定义或事实","scope":"适用范围","sourceQuestionIds":["q-0001"],"confidence":0.0}]}

要求：
1. 只保留对两道及以上题目有帮助，或对理解核心术语明显有帮助的知识卡。
2. 通用术语和版别事实分开；scope 必须写清版别、面额或观察条件，无法确定时写“通用概念”。
3. content 控制在 30-100 个汉字，不要写成题目解析，不要重复“所以选A”。
4. 每张卡必须给出 sourceQuestionIds，只能使用输入中的题目 ID。
5. 不要用标准答案本身作为唯一依据倒推事实；如果题目之间冲突，不生成该卡。
6. confidence 只能是 0 到 1 之间的数字，存在冲突或依据不足时应低于 0.7。

题目数据：
""" + json.dumps(rows, ensure_ascii=False)

def call_api(api_key, model, questions):
    payload = {"model": model, "messages": [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": build_prompt(questions)}], "response_format": {"type": "json_object"}, "thinking": {"type": "disabled"}, "max_tokens": 8192, "temperature": 0.1}
    request = urllib.request.Request("https://api.deepseek.com/chat/completions", data=json.dumps(payload, ensure_ascii=False).encode("utf-8"), headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request, timeout=180) as response:
        body = json.loads(response.read().decode("utf-8"))
    cards = json.loads(body["choices"][0]["message"].get("content", "")).get("cards")
    if not isinstance(cards, list):
        raise ValueError("response missing cards")
    return cards

def validate(cards, valid_ids):
    output = []
    for card in cards:
        if not isinstance(card, dict) or not card.get("content"):
            continue
        ids = [x for x in card.get("sourceQuestionIds", []) if x in valid_ids]
        terms = [str(x).strip() for x in card.get("terms", []) if str(x).strip()]
        if not ids or not terms:
            continue
        card["sourceQuestionIds"], card["terms"] = ids, terms
        card["confidence"] = max(0.0, min(1.0, float(card.get("confidence", 0))))
        output.append(card)
    return output

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", default="data/questions.json")
    parser.add_argument("--chapter", default="第二章 人民币防伪")
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument("--output", default="data/knowledge/agent_draft.json")
    args = parser.parse_args()
    api_key, model = load_config()
    if not api_key:
        raise SystemExit("请先配置 deepseek.local.json")
    questions = json.loads(Path(args.input).read_text(encoding="utf-8"))
    selected = [q for q in questions if q.get("chapter") == args.chapter][: args.limit]
    if not selected:
        raise SystemExit("没有匹配的题目")
    try:
        cards = validate(call_api(api_key, model, selected), {q["id"] for q in selected})
    except (urllib.error.URLError, urllib.error.HTTPError, KeyError, ValueError, json.JSONDecodeError) as error:
        raise SystemExit(f"知识库生成失败：{error}")
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(cards, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已生成候选知识卡 {len(cards)} 张，来源题目 {len(selected)} 道：{output}")

if __name__ == "__main__":
    main()
