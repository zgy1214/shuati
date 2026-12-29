"""Create an isolated question-bank experiment directory."""
import argparse
import json
from datetime import datetime
from pathlib import Path
import shutil


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", required=True, help="experiment directory name")
    parser.add_argument("--chapter", default="第二章 人民币防伪")
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument("--input", default="data/questions.json")
    parser.add_argument("--root", default="data/experiments")
    args = parser.parse_args()

    source = Path(args.input)
    questions = json.loads(source.read_text(encoding="utf-8"))
    selected = [q for q in questions if q.get("chapter") == args.chapter][: args.limit]
    if not selected:
        raise SystemExit("没有匹配的灰度题目")

    target = Path(args.root) / args.name
    if target.exists():
        raise SystemExit(f"实验目录已存在，为避免覆盖请换一个名称：{target}")
    target.mkdir(parents=True)
    (target / "miniprogram-data").mkdir()
    (target / "knowledge").mkdir()
    (target / "questions.json").write_text(json.dumps(questions, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    manifest = {
        "createdAt": datetime.now().isoformat(timespec="seconds"),
        "source": str(source),
        "chapter": args.chapter,
        "limit": args.limit,
        "questionIds": [q["id"] for q in selected],
        "status": "draft"
    }
    (target / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"实验环境已创建：{target}")
    print(f"灰度题目：{selected[0]['id']} - {selected[-1]['id']}，共 {len(selected)} 道")
    print(f"后续脚本输入：{target / 'questions.json'}")


if __name__ == "__main__":
    main()
