"""Audit an agent-built knowledge draft against its source questions."""
import argparse
import json
import urllib.request
from pathlib import Path


SYSTEM = """你是知识库审校员。检查候选知识卡是否能被来源题目支持，不能把题库标准答案当作无条件真理。重点检查：事实是否被来源题目支持、适用范围是否写清、是否把单题事实错误泛化、是否与来源题目冲突、是否只是重复题目。"""


def call(api_key, model, cards, questions):
    source = {q["id"]: {"question": q.get("question", ""), "options": q.get("options", []), "answer": q.get("answer", [])} for q in questions}
    payload = {"cards": cards, "sourceQuestions": source}
    prompt = """审计候选知识卡，严格返回 JSON：
{"items":[{"id":"卡片ID","severity":"ok|revise|reject","issues":["具体问题"],"confidence":0.0}]}

要求：每张卡都返回一条；severity 为 ok 仅表示内容可由来源题目支持且范围准确；revise 表示可通过缩小范围或改写修复；reject 表示事实无法支持或明显冲突。不要自行补充来源题目没有提供的知识。\n\n""" + json.dumps(payload, ensure_ascii=False)
    body = {"model": model, "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}], "response_format": {"type": "json_object"}, "thinking": {"type": "disabled"}, "max_tokens": 8192, "temperature": 0.1}
    request = urllib.request.Request("https://api.deepseek.com/chat/completions", data=json.dumps(body, ensure_ascii=False).encode("utf-8"), headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request, timeout=180) as response:
        result = json.loads(response.read().decode("utf-8"))
    return json.loads(result["choices"][0]["message"].get("content", "")).get("items", [])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--draft", required=True)
    parser.add_argument("--questions", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    config = json.loads(Path("deepseek.local.json").read_text(encoding="utf-8"))
    key, model = str(config.get("api_key", "")).strip(), str(config.get("model", "deepseek-flash")).strip()
    cards = json.loads(Path(args.draft).read_text(encoding="utf-8"))
    questions = json.loads(Path(args.questions).read_text(encoding="utf-8"))
    results = {x.get("id"): x for x in call(key, model, cards, questions) if x.get("id")}
    verified = []
    for card in cards:
        audit = results.get(card.get("id"), {})
        if audit.get("severity") == "ok":
            card["audit"] = audit
            verified.append(card)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(verified, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"候选知识卡 {len(cards)} 张，通过 {len(verified)} 张，输出：{output}")


if __name__ == "__main__":
    main()
