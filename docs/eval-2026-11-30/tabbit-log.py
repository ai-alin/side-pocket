# 把 tabbit-run.sh 的输出（stdin）记进 tabbit-log.jsonl 并打印分组摘要
import json,sys
from urllib.parse import urlparse
raw=json.load(sys.stdin); out=raw["result"]["value"]
open("/Users/rongshi/Code/side-pocket/docs/eval-2026-11-30/tabbit-log.jsonl","a").write(json.dumps(out,ensure_ascii=False)+"\n")
s=out["state"]; by={}
for t in s["tabs"]: by.setdefault(t["groupId"],[]).append(f"{t['title'][:40]} <{urlparse(t['url']).hostname}>")
print(json.dumps({k:out[k] for k in ("setKey","round","action")},ensure_ascii=False),"tabs",len(s["tabs"]),"groups",[f"{g['title']}({g['color']})" for g in s["groups"]])
for g in s["groups"]:
    print(f"\n## {g['title']} [{g['color']}]"); [print("  - "+x) for x in by.get(g["id"],[])]
if -1 in by: print("\n## 组外"); [print("  - "+x) for x in by[-1]]
