# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/yovmiar19/top10-wordfreq-entry/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/yovmiar19/top10-wordfreq-entry/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Top-10 most frequent words (count descending, ties lexicographic ascending)
from `/input/<id>.in` to `/output/<id>.out`, Node.js 22 standard library only.

One pass over the raw bytes with a custom open-addressing hash table. Words
of up to 10 letters are packed exactly into a base-32 number (5 bits per
letter, zero-padded), so the packed key is the word itself: equality is exact
and ascending key order is ascending lexicographic order. Longer words are
stored by offset into the input buffer and always confirmed with an exact
byte comparison, so hash collisions never merge different words. Very large
inputs use a two-phase scan with a sampled hash for long words plus native
`Buffer.compare` confirmation.

Benchmarked locally at roughly 4x the CPU speed of a latin1 split + Map
counter on prose-like, few-distinct, many-distinct, all-tied and long-word
texts; verified against a brute-force counter on tie, long-word, mixed
whitespace and >65,535-count cases.
