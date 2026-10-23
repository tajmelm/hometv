import assert from 'node:assert/strict';
import { parseM3u } from '../src/m3u.ts';

const sample = `#EXTM3U
#EXTINF:-1 tvg-id="ch.one" tvg-chno="7" tvg-logo="http://x/logo.png" group-title="News, Info",Kanal Eins, HD
http://server/live/1.ts

#EXTINF:-1,Ohne Attribute
#EXTGRP:Sport
http://server/live/2.m3u8
#EXTINF:-1 tvg-id="ch.one" group-title="Backup",Kanal Eins Backup
http://server/live/3.ts
# a comment
http://orphan-url-without-extinf
`;

const ch = parseM3u(sample);
assert.equal(ch.length, 3);

assert.equal(ch[0].name, 'Kanal Eins, HD');
assert.equal(ch[0].group, 'News, Info');
assert.equal(ch[0].number, 7);
assert.equal(ch[0].logo, 'http://x/logo.png');
assert.equal(ch[0].id, 'tvg:ch.one');

assert.equal(ch[1].name, 'Ohne Attribute');
assert.equal(ch[1].group, 'Sport');
assert.equal(ch[1].number, 2);
assert.equal(ch[1].id, 'n:sport|ohne attribute');

assert.equal(ch[2].id, 'tvg:ch.one#1', 'duplicate tvg-id gets a unique suffix');

console.log('m3u parser: all tests passed');
