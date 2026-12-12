# Fonts

Two faces, both licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org); the licence texts
sit beside the files.

| Family | Weights | Use |
| --- | --- | --- |
| Cairo | 400, 600, 700, 800, 900 | Body text, buttons, and titles in Black (`AppText.sans`, `AppText.display`) |
| Rakkas | 400 | Logo lettering, posters, promo titles and scores (`AppFonts.display`, `AppText.poster`, `AppText.num`) |

Cairo files are the static TTFs Google Fonts serves for each weight, so
Flutter picks a weight by `FontWeight` alone. Rakkas comes from
`google/fonts` (`ofl/rakkas`).
