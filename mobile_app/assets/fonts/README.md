# Fonts

Two faces, both licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org); the licence texts
sit beside the files.

| Family | Weights | Use |
| --- | --- | --- |
| Cairo | 400, 600, 700, 800, 900 | Body text, buttons, and titles in Black (`AppText.sans`, `AppText.display`) |
| Lalezar | 400 | Logo lettering, posters, promo titles and scores (`AppText.poster`, `AppText.num`) |

The Dec 5 notes moved titles to Cairo and posters, promos and scores to
Lalezar, replacing Alfa Slab One and Rakkas.

Cairo files are the static TTFs Google Fonts serves for each weight, so
Flutter picks a weight by `FontWeight` alone. Lalezar comes from
`google/fonts` (`ofl/lalezar`).
