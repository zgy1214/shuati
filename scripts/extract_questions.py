import json
import re
import sys
from pathlib import Path

import pdfplumber


QUESTION_RE = re.compile(r"(?m)^(\d+)[、.]\s*(.*)$")
ANSWER_RE = re.compile(r"【答案】\s*(.+?)\s*$")
TYPE_RE = re.compile(r"(单选题|多选题|判断题|案例题)")
OPTION_RE = re.compile(r"(?m)^([A-H])[、.]\s*(.*?)(?=\s*[；;]?$)")


# Corrections for defects that already exist in the source PDF. Keep these
# declarative so every regenerated data set receives the same reviewed fixes.
QUESTION_OVERRIDES = {
    "q-0192": {
        "options": [
            {"key": "A", "text": "100元"},
            {"key": "B", "text": "50元"},
            {"key": "C", "text": "20元"},
            {"key": "D", "text": "10元"},
            {"key": "E", "text": "5元。"},
        ],
    },
    "q-0449": {"type": "multiple"},
    "q-0456": {"option_text": {"B": "纤维在票面正背面满版随机分布"}},
    "q-1045": {
        "question": "《货币真伪鉴定书》“有效证件类型”栏必须填写居民身份证。（）",
    },
    "q-1205": {
        "question": "根据人民银行要求，从2018年起（）纳入冠字号码查询解决假币纠纷工作。",
    },
}


def normalize(text: str) -> str:
    text = text.replace("\u3000", " ").replace("\r", "")
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def apply_overrides(item):
    override = QUESTION_OVERRIDES.get(item["id"], {})
    for field in ("type", "question", "options", "answer"):
        if field in override:
            item[field] = override[field]
    option_text = override.get("option_text", {})
    for option in item["options"]:
        if option["key"] in option_text:
            option["text"] = option_text[option["key"]]


def validate_records(records):
    anomalies = []
    seen_ids = set()
    for item in records:
        if item["id"] in seen_ids:
            anomalies.append({"reason": "duplicate_id", "id": item["id"]})
        seen_ids.add(item["id"])

        if not item["answer"]:
            anomalies.append({"reason": "empty_answer", "id": item["id"]})
            continue
        if item["type"] == "true_false":
            if item["options"] or item["answer"] not in (["正确"], ["错误"]):
                anomalies.append({"reason": "invalid_true_false", "id": item["id"]})
            continue

        keys = [option["key"] for option in item["options"]]
        expected_keys = list("ABCDEFGH"[: len(keys)])
        if len(keys) < 2:
            anomalies.append({"reason": "few_options", "id": item["id"], "count": len(keys)})
        if keys != expected_keys:
            anomalies.append({"reason": "invalid_option_keys", "id": item["id"], "keys": keys})
        if any(answer not in keys for answer in item["answer"]):
            anomalies.append({"reason": "answer_outside_options", "id": item["id"]})
        if item["type"] == "single" and len(item["answer"]) != 1:
            anomalies.append({"reason": "single_answer_count", "id": item["id"]})
        if item["type"] == "multiple" and len(item["answer"]) < 2:
            anomalies.append({"reason": "multiple_answer_count", "id": item["id"]})
    return anomalies


def write_bundle(records, output_dir):
    output_dir.mkdir(parents=True, exist_ok=True)
    chunks = [records[start : start + 200] for start in range(0, len(records), 200)]
    for index, chunk in enumerate(chunks):
        target = output_dir / f"questions-{index}.js"
        target.write_text(
            "module.exports = " + json.dumps(chunk, ensure_ascii=False, separators=(",", ":")) + ";\n",
            encoding="utf-8",
        )
    for stale in output_dir.glob("questions-*.js"):
        match = re.fullmatch(r"questions-(\d+)\.js", stale.name)
        if match and int(match.group(1)) >= len(chunks):
            stale.unlink()
    index_lines = ["var questions = [];"]
    index_lines.extend(
        f"questions = questions.concat(require('./questions-{index}'));"
        for index in range(len(chunks))
    )
    index_lines.append("module.exports = questions;")
    (output_dir / "index.js").write_text("\n".join(index_lines) + "\n", encoding="utf-8")


def parse_pdf(pdf_path: Path):
    records = []
    anomalies = []
    chapter = ""
    section = ""
    current_type = ""
    page_texts = []
    with pdfplumber.open(pdf_path) as pdf:
        for page_no, page in enumerate(pdf.pages, 1):
            text = normalize(page.extract_text() or "")
            page_texts.append((page_no, text))

    full = "\n".join(f"\n@@PAGE:{n}@@\n{t}" for n, t in page_texts)
    lines = full.splitlines()
    current = None
    current_option = None
    current_page = None
    for line in lines:
        line = normalize(line)
        page_marker = re.match(r"^@@PAGE:(\d+)@@$", line)
        if page_marker:
            current_page = int(page_marker.group(1))
            continue
        if not line or line.startswith("沈阳中钞信达") or re.match(r"^—?\d+—?$", line):
            continue
        if line.startswith("第") and re.search(r"第.+章", line):
            chapter = line
            section = ""
            continue
        if re.match(r"^[一二三四五六七八九十]+、", line) and "题" not in line:
            section = line
            continue
        mtype = TYPE_RE.search(line)
        if mtype:
            current_type = mtype.group(1)
            continue
        mq = re.match(r"^(\d+)[、.]\s*(.*)$", line)
        if mq:
            if current:
                anomalies.append({"reason": "missing_answer", "id": current["id"], "question": current["question"]})
                records.append(current)
            qnum, body = mq.groups()
            current = {
                "id": f"q-{len(records)+1:04d}",
                "number": int(qnum),
                "chapter": chapter,
                "section": section,
                "type": {"单选题": "single", "多选题": "multiple", "判断题": "true_false", "案例题": "case"}.get(current_type, "unknown"),
                "question": body,
                "options": [],
                "answer": [],
                "explanation": "",
                "source_page": current_page,
            }
            current_option = None
            continue
        if not current:
            continue
        ma = ANSWER_RE.search(line)
        if ma:
            raw_answer = ma.group(1).strip().rstrip("。；;")
            if current["type"] == "true_false":
                current["answer"] = [raw_answer]
            else:
                current["answer"] = list(re.findall(r"[A-H]", raw_answer))
            if current["answer"] and current["id"] not in {x["id"] for x in records}:
                records.append(current)
            current = None
            current_option = None
            continue
        mo = re.match(r"^([A-H])[、.]\s*(.*)$", line)
        if mo:
            current_option = {"key": mo.group(1), "text": mo.group(2)}
            current["options"].append(current_option)
        elif not line.startswith("【"):
            if current_option:
                current_option["text"] += line
            else:
                current["question"] += line
    if current:
        anomalies.append({"reason": "missing_answer", "id": current["id"], "question": current["question"]})
        records.append(current)
    for item in records:
        for option in item["options"]:
            option["text"] = option["text"].rstrip("；;")
        # The PDF only labels these as case questions. Use answer cardinality
        # to provide the correct single-choice or multiple-choice interaction.
        if item["chapter"] == "第六章 案例题" and len(item["options"]) >= 2:
            if len(item["answer"]) == 1 and re.fullmatch(r"[A-H]{2,}", item["answer"][0]):
                item["answer"] = list(item["answer"][0])
            item["type"] = "single" if len(item["answer"]) == 1 else "multiple"
        # Some PDF text runs glue the answer marker/value to the preceding line.
        if not item["answer"]:
            glued = re.search(r"(?:\s|。)([A-H]{1,4})$", item["question"])
            if glued:
                item["answer"] = list(glued.group(1))
                item["question"] = item["question"][: glued.start(1)].rstrip()
        # A few lines contain all options inline; split them into normal options.
        if item["type"] in {"single", "multiple"} and len(item["options"]) < 2:
            inline = list(re.finditer(r"([A-H])\s*[、.]\s*", item["question"]))
            if len(inline) >= 2:
                stem = item["question"][: inline[0].start()].rstrip()
                opts = []
                for idx, match in enumerate(inline):
                    end = inline[idx + 1].start() if idx + 1 < len(inline) else len(item["question"])
                    opts.append({"key": match.group(1), "text": item["question"][match.end():end].strip().rstrip("；;")})
                item["question"] = stem
                item["options"] = opts
        apply_overrides(item)
    valid = {item["id"]: item for item in records}
    anomalies = [a for a in anomalies if not (a["reason"] in {"missing_answer", "empty_answer"} and valid.get(a["id"], {}).get("answer"))]
    anomalies = [a for a in anomalies if not (a["reason"] == "few_options" and len(valid.get(a["id"], {}).get("options", [])) >= 2)]
    anomalies.extend(validate_records(records))
    return records, anomalies


def main():
    if len(sys.argv) not in {3, 4}:
        raise SystemExit("usage: extract_questions.py input.pdf output_dir [bundle_dir]")
    pdf_path, output_dir = map(Path, sys.argv[1:3])
    bundle_dir = Path(sys.argv[3]) if len(sys.argv) == 4 else None
    output_dir.mkdir(parents=True, exist_ok=True)
    records, anomalies = parse_pdf(pdf_path)
    (output_dir / "questions.json").write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    (output_dir / "parse_report.json").write_text(
        json.dumps(
            {
                "total": len(records),
                "anomalies": anomalies,
                "overrides_applied": sorted(QUESTION_OVERRIDES),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    if bundle_dir:
        write_bundle(records, bundle_dir)
    print(json.dumps({"total": len(records), "anomalies": len(anomalies)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
