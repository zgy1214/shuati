"""Explicitly promote selected experiment explanations to the canonical bank."""
import argparse
import json
import shutil
from datetime import datetime
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--experiment", required=True)
    parser.add_argument("--target", default="data/questions.json")
    parser.add_argument("--output-dir", default="miniprogram/data")
    parser.add_argument("--ids", default="", help="optional comma-separated IDs; defaults to experiment manifest")
    parser.add_argument("--confirm", action="store_true", help="required confirmation for canonical writes")
    args = parser.parse_args()
    if not args.confirm:
        raise SystemExit("这是正式提升操作，请加 --confirm")

    root = Path(args.experiment)
    experiment = json.loads((root / "questions.json").read_text(encoding="utf-8"))
    target_path = Path(args.target)
    canonical = json.loads(target_path.read_text(encoding="utf-8"))
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    ids = set(x.strip() for x in args.ids.split(",") if x.strip()) or set(manifest["questionIds"])
    by_id = {q["id"]: q for q in experiment if q.get("id") in ids}
    if by_id.keys() != ids:
        raise SystemExit("实验数据缺少要提升的题目，未执行任何写入")

    backup = target_path.with_name(target_path.stem + ".before-promote" + target_path.suffix)
    shutil.copy2(target_path, backup)
    for item in canonical:
        if item.get("id") in by_id:
            item.update(by_id[item["id"]])
    target_path.write_text(json.dumps(canonical, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    for old in output_dir.glob("questions-*.js"):
        old.unlink()
    for start in range(0, len(canonical), 200):
        chunk = canonical[start : start + 200]
        (output_dir / f"questions-{start // 200}.js").write_text("module.exports = " + json.dumps(chunk, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    manifest["status"] = "promoted"
    manifest["promotedAt"] = datetime.now().isoformat(timespec="seconds")
    (root / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已提升 {len(ids)} 道题，正式题库备份：{backup}")


if __name__ == "__main__":
    main()
