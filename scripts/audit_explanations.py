"""Audit generated explanations without modifying the question bank."""

import argparse
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path


SYSTEM_PROMPT = """你是题库质量审校员，负责审计 AI 生成的中文题目解析。
你不能修改题目或标准答案，只能判断解析质量。
重点检查：
1. major：解析明确与标准答案冲突，或给出明显错误/危险的法规、事实结论；
2. medium：解析与答案关系不够紧密、强行解释答案冲突、关键选项理由错误，或大量废话影响学习；
3. minor：轻微不严谨、重复、措辞或格式问题，但不影响答案理解；
4. ok：解析与题目、选项、标准答案一致，且有有效解释。
如果题库标准答案本身可能有争议，解析应明确提示，而不是编造理由。"""


def prompt_for(items):
    payload = []
    for q in items:
        payload.append(
            {
                "id": q["id"],
                "type": q["type"],
                "question": q["question"],
                "options": q.get("options", []),
                "answer": q.get("answer", []),
                "explanation": q.get("explanation", ""),
            }
        )
    return """请审计下面这些题目的解析，严格返回 JSON：
{"items":[{"id":"题目ID","severity":"major|medium|minor|ok","issues":["具体问题"],"suggestion":"简短修改建议","confidence":0.0}]}

要求：
- 每道题都必须返回一条结果，id 必须保持不变。
- issues 只写可核验的具体问题，不要泛泛评价。
- 若无问题，issues 返回空数组，suggestion 返回空字符串，severity 为 ok。
- 不要因为解析没有展开每个错误选项就判 major；只有影响正确理解时才判 medium。
- 不要重新作答；先以给定标准答案为基准检查解析是否自洽。
- 如果发现标准答案和选项字面含义冲突，判 medium 或 major，并明确指出冲突位置。
- 输出必须是合法 JSON，不要 Markdown。

待审计数据：
""" + json.dumps(payload, ensure_ascii=False)


def load_config():
    config = json.loads(Path("deepseek.local.json").read_text(encoding="utf-8"))
    key = str(config.get("api_key", "")).strip()
    model = str(config.get("model", "deepseek-flash")).strip()
    return key, model


def call_api(api_key, model, items):
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt_for(items)},
        ],
        "response_format": {"type": "json_object"},
        "thinking": {"type": "disabled"},
        "max_tokens": 4096,
        "temperature": 0.1,
    }
    request = urllib.request.Request(
        "https://api.deepseek.com/chat/completions",
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        result = json.loads(response.read().decode("utf-8"))
    content = result["choices"][0]["message"].get("content")
    if not content:
        raise ValueError("empty audit response")
    parsed = json.loads(content)
    rows = parsed.get("items")
    if not isinstance(rows, list):
        raise ValueError("audit response missing items")
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--output", default="data/explanation_audit.json")
    parser.add_argument("--input", default="data/questions.json")
    parser.add_argument("--chapter", default="")
    parser.add_argument("--delay", type=float, default=0.2)
    args = parser.parse_args()

    api_key, model = load_config()
    questions = json.loads(Path(args.input).read_text(encoding="utf-8"))
    if args.chapter:
        questions = [q for q in questions if q.get("chapter") == args.chapter]
    if args.limit:
        questions = questions[: args.limit]
    output_path = Path(args.output)
    existing = {}
    if output_path.exists():
        existing = {x["id"]: x for x in json.loads(output_path.read_text(encoding="utf-8"))}
    pending = [q for q in questions if q["id"] not in existing]
    print(f"待审计 {len(pending)} 道，模型：{model}")

    for start in range(0, len(pending), args.batch_size):
        batch = pending[start : start + args.batch_size]
        try:
            rows = call_api(api_key, model, batch)
            returned = {x.get("id"): x for x in rows if x.get("id")}
            for q in batch:
                row = returned.get(q["id"])
                if row:
                    existing[q["id"]] = row
                else:
                    existing[q["id"]] = {
                        "id": q["id"],
                        "severity": "medium",
                        "issues": ["模型未返回该题审计结果"],
                        "suggestion": "人工复核",
                        "confidence": 0.0,
                    }
            output_path.write_text(
                json.dumps(list(existing.values()), ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            print(f"[{min(start + len(batch), len(pending))}/{len(pending)}] 完成")
        except (urllib.error.URLError, urllib.error.HTTPError, KeyError, ValueError, json.JSONDecodeError) as error:
            print(f"[{start + 1}-{start + len(batch)}] 失败：{error}")
        time.sleep(args.delay)


if __name__ == "__main__":
    main()
