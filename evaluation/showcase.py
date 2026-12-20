"""Create a portable portfolio from an allowlist of two sanitized recordings."""
from base64 import b64encode
from pathlib import Path

root=Path(__file__).resolve().parents[1]
docs=root/"docs"
page=(docs/"showcase.html").read_text(encoding="utf-8")
for filename in ("engineering.mp4","clipmind-tour.mp4"):
    assert page.count(filename)==1
    data=b64encode((docs/filename).read_bytes()).decode("ascii")
    page=page.replace(filename,"data:video/mp4;base64,"+data)
out=root/"local"/"ClipMind-portfolio.html"
out.parent.mkdir(exist_ok=True)
out.write_text(page,encoding="utf-8")
print("Created",out.name,out.stat().st_size,"bytes")
