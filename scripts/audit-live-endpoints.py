#!/usr/bin/env python3
"""Bounded manifest-only audit, no credentials, media or URL export; only verified HTTPS redirects."""
import argparse, concurrent.futures, ipaddress, json, re, socket, ssl, http.client, urllib.parse
from collections import Counter
from pathlib import Path

def inventory(files):
    rows = {}
    for file in files:
        info = ''
        for raw in Path(file).read_text(encoding='utf-8-sig').splitlines():
            line = raw.strip()
            if line.startswith('#EXTINF:'):
                info = line
                continue
            if not info or not line or line.startswith('#'):
                continue
            match = re.search(r'tvg-id="([^"]*)"', info)
            info = ''
            if not match or not re.search(r'(?:\.br(?:@[^@]+)?|@(?:brazil|br))$', match[1], re.I):
                continue
            key = re.sub(r'@(?:sd|hd|fhd|uhd|4k|[0-9]{3,4}p)$', '', match[1].lower())
            rows.setdefault(key,set()).add(line)
    return rows

def verified_target(url):
    try:
        p=urllib.parse.urlsplit(url)
        if p.scheme != 'https' or not p.hostname or p.username or p.password or p.port not in (None,443):
            return None
        if not re.fullmatch(r'[a-zA-Z0-9.-]+\.[a-zA-Z]{2,63}',p.hostname):
            return None
        addresses=socket.getaddrinfo(p.hostname,443,type=socket.SOCK_STREAM)
        if not addresses or not all(ipaddress.ip_address(a[4][0]).is_global for a in addresses):
            return None
        return p, addresses[0][4][0]
    except (ValueError,OSError):
        return None

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, address):
        super().__init__(host, timeout=7, context=ssl.create_default_context())
        self.address=address
    def connect(self):
        # Connect only to the verified public DNS answer, retaining SNI/certificate validation.
        raw=socket.create_connection((self.address,443),self.timeout)
        try:
            self.sock=self._context.wrap_socket(raw,server_hostname=self.host)
        except Exception:
            raw.close()
            raise

def probe(url, redirects=0):
    target=verified_target(url)
    if not target:
        return 'host_not_verified', False
    p,address=target
    connection=PinnedHTTPS(p.hostname,address)
    try:
        path=p.path or '/'
        if p.query:
            path+='?'+p.query
        connection.request('GET',path,headers={'Origin':'https://velyon-play.vercel.app','User-Agent':'Velyon-Manifest-Audit/1.0','Accept':'application/vnd.apple.mpegurl, application/x-mpegURL, */*'})
        res=connection.getresponse()
        if res.status in (301,302,303,307,308):
            location=res.getheader('Location')
            if not location or redirects >= 3:
                return 'redirect_limit_or_missing',False
            next_url=urllib.parse.urljoin(url,location)
            if urllib.parse.urlsplit(next_url).scheme != 'https':
                return 'redirect_insecure',False
            # Close before following; revalidate/pin every destination and never carry credentials.
            connection.close()
            return probe(next_url,redirects+1)
        if res.status != 200:
            return f'http_{res.status}',False
        cors=res.getheader('Access-Control-Allow-Origin') in ('*','https://velyon-play.vercel.app')
        # Read only the prefix first; never download a large non-manifest body.
        prefix=res.read(64)
        if not prefix.lstrip().startswith(b'#EXTM3U'):
            return 'not_hls_manifest',cors
        data=prefix+res.read(65536-len(prefix))
        if b'#EXT-X-ENDLIST' in data:
            return 'ended_manifest',cors
        if b'#EXT-X-STREAM-INF' not in data and b'#EXTINF:' not in data:
            return 'not_hls_media_or_master',cors
        return 'hls_manifest_only',cors
    except (OSError,ValueError,http.client.HTTPException):
        return 'network_error',False
    finally:
        connection.close()

def test(row):
    key,urls=row
    safe=[url for url in sorted(urls) if url.startswith('https://')]
    if not safe:
        return {'channel':key,'https':0,'results':[{'status':'no_https','cors':False}]}
    return {'channel':key,'https':len(safe),'results':[{'status':status,'cors':cors} for status,cors in map(probe,safe)]}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',required=True)
    parser.add_argument('files',nargs='+')
    args=parser.parse_args()
    rows=inventory(args.files)
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        results=list(pool.map(test,sorted(rows.items())))
    summary=Counter(r['status'] for row in results for r in row['results'])
    report={'channels':len(rows),'summary':dict(summary),'cors_hls':sum(r['status']=='hls_manifest_only' and r['cors'] for row in results for r in row['results']),'results':results}
    Path(args.output).write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='results'},indent=2))
