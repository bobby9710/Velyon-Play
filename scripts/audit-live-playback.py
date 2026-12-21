#!/usr/bin/env python3
"""Bounded, transient public HLS media check. Never publishes URLs/media or bypasses access controls."""
import argparse, concurrent.futures, collections, importlib.util, json, re, subprocess, tempfile
from pathlib import Path
from urllib.parse import urljoin
from http.client import HTTPException

spec=importlib.util.spec_from_file_location("manifest_audit",Path(__file__).with_name("audit-live-endpoints.py"))
audit=importlib.util.module_from_spec(spec); spec.loader.exec_module(audit)
ORIGIN="https://velyon-play.vercel.app"
# Known subscription brands: do not retrieve media from unverified third-party streams.
RIGHTS_HOLD={"comedycentralbrasil.br","dreamworkschannellatinamerica.us@brazil","foodnetworklatinamerica.us@brazil","nickelodeon.br","tooncastbrasil.br","tcm10hd.br"}
class ProbeError(Exception): pass
def fetch(url,limit,redirects=0):
    target=audit.verified_target(url)
    if not target: raise ProbeError("host_not_verified")
    p,ip=target
    conn=audit.PinnedHTTPS(p.hostname,ip)
    try:
        conn.request("GET",(p.path or "/")+("?"+p.query if p.query else ""),headers={"Origin":ORIGIN,"User-Agent":"Velyon-Playback-Audit/1.0"})
        res=conn.getresponse()
        if res.status in (301,302,303,307,308):
            dest=res.getheader("Location")
            if not dest or redirects>=3: raise ProbeError("redirect_limit")
            conn.close(); return fetch(urljoin(url,dest),limit,redirects+1)
        if res.status!=200: raise ProbeError(f"http_{res.status}")
        if res.getheader("Access-Control-Allow-Origin") not in ("*",ORIGIN): raise ProbeError("missing_cors")
        data=res.read(limit+1)
        if len(data)>limit: raise ProbeError("size_limit")
        return data,url
    except (OSError,ValueError,HTTPException): raise ProbeError("network_error")
    finally: conn.close()
def playlist(url,depth=0):
    if depth>2: raise ProbeError("nested_master_limit")
    data,final=fetch(url,131072)
    if not data.lstrip().startswith(b"#EXTM3U"): raise ProbeError("not_hls")
    lines=[i.strip() for i in data.decode("utf8","replace").splitlines() if i.strip()]
    if "#EXT-X-ENDLIST" in lines: raise ProbeError("not_live")
    # Do not request decryption keys, DRM, or alternate audio without an explicit multiplexed variant.
    if any(i.startswith("#EXT-X-KEY:") and not re.search(r'METHOD=NONE(?:,|$)',i) for i in lines): raise ProbeError("encrypted")
    variants=[]
    for i,line in enumerate(lines[:-1]):
        if line.startswith("#EXT-X-STREAM-INF:") and not lines[i+1].startswith("#"):
            rate=re.search(r'(?:^|,)BANDWIDTH=(\d+)',line.split(":",1)[1])
            variants.append((int(rate[1]) if rate else 10000000,urljoin(final,lines[i+1])))
    if variants: return playlist(sorted(variants)[0][1],depth+1)
    if any(i.startswith("#EXT-X-BYTERANGE") for i in lines): raise ProbeError("byte_range_unsupported")
    segments=[urljoin(final,i) for i in lines if not i.startswith("#")]
    if len(segments)<2: raise ProbeError("insufficient_segments")
    init=None
    for i in lines:
        if i.startswith("#EXT-X-MAP:"):
            m=re.search(r'URI="([^"]+)"',i)
            if m and "BYTERANGE=" not in i: init=urljoin(final,m[1])
            else: raise ProbeError("unsupported_init")
    return segments[-3:-1] or segments[-2:],init
def decode(data,fmt):
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/("sample.ts" if fmt=="mpegts" else "sample.mp4"); path.write_bytes(data)
        args=["ffprobe","-v","error","-protocol_whitelist","file,pipe","-f",fmt,"-show_streams","-of","json",str(path)]
        try:
            p=subprocess.run(args,capture_output=True,timeout=12)
            streams=json.loads(p.stdout).get("streams",[])
            v=next((x for x in streams if x.get("codec_type")=="video"),None); a=next((x for x in streams if x.get("codec_type")=="audio"),None)
            if not v or not a: raise ProbeError("missing_video_or_audio")
            f=subprocess.run(["ffmpeg","-nostdin","-v","error","-protocol_whitelist","file,pipe","-f",fmt,"-i",str(path),"-t","4","-map","0:v:0","-map","0:a:0","-progress","pipe:1","-f","null","-"],capture_output=True,timeout=18)
            frames=max([int(x) for x in re.findall(rb"(?m)^frame=(\d+)",f.stdout)] or [0])
            duration=max([int(x) for x in re.findall(rb"(?m)^out_time_us=(\d+)",f.stdout)] or [0])
            if f.returncode or frames<10 or duration<500000: raise ProbeError("decode_failed")
            return {"status":"decoded","frames":frames,"seconds":round(duration/1000000,2),"resolution":f"{v.get('width',0)}x{v.get('height',0)}","video":v.get("codec_name"),"audio":a.get("codec_name"),"audio_language":a.get("tags",{}).get("language","unknown"),"subtitles":[x.get("tags",{}).get("language","unknown") for x in streams if x.get("codec_type")=="subtitle"]}
        except (subprocess.TimeoutExpired,ValueError,OSError): raise ProbeError("decode_error")
def fingerprint(url):
    # Same compact key as the player; no stream addresses in reports.
    h=2166136261
    raw=url.encode("utf-16-le")
    for i in range(0,len(raw),2):
        h=((h^int.from_bytes(raw[i:i+2],"little"))*16777619)&0xffffffff
    alphabet="0123456789abcdefghijklmnopqrstuvwxyz"; result=""
    while h:
        h,r=divmod(h,36);result=alphabet[r]+result
    return result or "0"
def test(key,urls):
    if key in RIGHTS_HOLD: return {"channel":key,"status":"rights_hold"}
    candidates=sorted(u for u in urls if u.startswith("https://"))
    if not candidates: return {"channel":key,"status":"not_in_current_inventory"}
    last="no_source"
    for url in candidates[:2]:
        try:
            segments,init=playlist(url)
            data=b""
            if init: data=fetch(init,1000000)[0]
            for segment in segments:
                data+=fetch(segment,6000000)[0]
            fmt="mov" if init else "mpegts"
            # Force a specific demuxer; never allow nested network fetches by FFmpeg.
            if not init and (not data or data[0]!=0x47): raise ProbeError("unsupported_media_format")
            return {"channel":key,"sourceId":fingerprint(url),**decode(data,fmt)}
        except ProbeError as e: last=str(e)
        except Exception: last="unexpected_probe_error"
    return {"channel":key,"status":last}
if __name__=="__main__":
    p=argparse.ArgumentParser(); p.add_argument("--output",required=True); p.add_argument("files",nargs="+"); args=p.parse_args()
    keys=json.loads(Path(__file__).with_name("live-audit-candidates.json").read_text()); rows=audit.inventory(args.files)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results=list(pool.map(lambda k:test(k,rows.get(k,set())),keys))
    report={"channels":len(keys),"summary":dict(collections.Counter(x["status"] for x in results)),"results":results}
    Path(args.output).write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({"channels":report["channels"],"summary":report["summary"]},indent=2))
