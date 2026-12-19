// Generates FEATURES.md from src/catalog.ts so counts are never inflated by hand.
import { writeFileSync } from 'node:fs';
import { BOT_COMMANDS, API_ENDPOINTS, PLATFORM_FEATURES, catalogCounts } from '../src/catalog';
const c=catalogCounts();
const group=(entries:{category:string;name:string;description:string}[])=>{
 const map=new Map<string,typeof entries>();
 for(const e of entries){if(!map.has(e.category))map.set(e.category,[]);map.get(e.category)!.push(e);}
 return [...map.entries()].map(([cat,items])=>
  `### ${cat} (${items.length})\n\n`+items.map(i=>`- \`${i.name}\`${i.description?' — '+i.description:''}`).join('\n')).join('\n\n');};
const md=`# Lilo Proxy — Feature Catalog (generated)

> Generated from \`src/catalog.ts\` by \`npm run features:gen\`. Counts below are exact
> registry counts, not marketing numbers. "Hundreds of capabilities" is reached as
> ${c.commands} bot commands + ${c.endpoints} HTTP endpoints + ${c.platformFeatures} platform
> features = **${c.total} catalogued capabilities**. New tools/commands are added by
> registering them in \`src/tools.ts\` / \`src/creator.ts\` / \`src/catalog.ts\` and adding a handler.

## Core product: healthy public proxies from GitHub

Aggregates **public** GitHub proxy lists (see SOURCES.md for live verification and
licenses), normalizes/dedupes/ranks them, health-checks them, and delivers only
currently healthy proxies in Telegram: MTProto, Telegram WEB proxy, Telegram
SOCKS5, general SOCKS5/SOCKS4, HTTP/HTTPS. Health is labeled by method and time;
untested proxies are never delivered. Private/reserved IPs and credentialed
proxies are blocked. Public proxies are untrusted — the bot warns users never to
send passwords/tokens through them.

## Exact counts

| Surface | Count |
|---|---:|
| Bot commands | ${c.commands} |
| Utility tools | ${c.utilityTools} |
| Creator tools | ${c.creatorTools} |
| HTTP endpoints | ${c.endpoints} |
| Platform features | ${c.platformFeatures} |
| **Total catalogued** | **${c.total}** |

## Bot commands (${c.commands})

${group(BOT_COMMANDS)}

## HTTP endpoints (${c.endpoints})

${group(API_ENDPOINTS)}

## Platform features (${c.platformFeatures})

${PLATFORM_FEATURES.map(f=>'- '+f.name).join('\n')}

## Explicitly NOT implemented

- Private, stolen or credentialed proxies
- Delivering untested/collected-only proxies
- Session automation, mass account creation, ban evasion
- Credential/card checking, scraping of private data, spam
`;
writeFileSync(new URL('../FEATURES.md',import.meta.url),md);
console.log('FEATURES.md written',c);
