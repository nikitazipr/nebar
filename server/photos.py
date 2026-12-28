"""Resolve iimg share pages on demand. Only return the host's image URL."""
import re
import time
from functools import lru_cache
from html.parser import HTMLParser

import requests


class Preview(HTMLParser):
    image = None

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag != "meta" or fields.get("property") != "og:image":
            return
        url = fields.get("content") or ""
        if re.fullmatch(r"https://s\d{1,4}\.iimage\.su/s/[\w./-]{1,500}\.(?:jpe?g|webp|png)", url, re.I):
            self.image = url


@lru_cache(maxsize=256)
def _preview(code, hour):
    with requests.get("https://iimg.su/i/" + code, timeout=4, stream=True,
                      allow_redirects=False) as response:
        if response.status_code != 200:
            return None
        parser = Preview()
        parser.feed(response.raw.read(131072, decode_content=True).decode("utf-8", "ignore"))
        return parser.image


def shared_image(ref):
    match = re.fullmatch(r"https://iimg\.su/i/([a-zA-Z0-9_-]{3,64})/?", ref)
    if match:
        return _preview(match[1], int(time.time()//3600))
