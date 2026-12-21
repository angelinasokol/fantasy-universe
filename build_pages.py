"""Generate physical entry points. Each book and chapter has its own URL."""
from pathlib import Path
ROOT = Path(__file__).parent
PAGES = 'index menu books author book contents read library account settings login writer register recover verify checkout payment result terms privacy consent admin edit orders delete review'.split()
if __name__ == '__main__':
    source = (ROOT / 'index.html').read_bytes()
    for name in PAGES[1:]:
        (ROOT / (name+'.html')).write_bytes(source)
