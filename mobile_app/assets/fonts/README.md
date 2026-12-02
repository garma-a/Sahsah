# Fonts

The final design's faces ("Sa7Sa7 final Design", app version V2), plus
Rakkas from the website. All three are licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org); the licence texts
sit beside the files.

| Family | Weights | Use |
| --- | --- | --- |
| Alfa Slab One | 400 | Headings and numbers (`AppText.display`, `AppText.num`) |
| Cairo | 400, 600, 700, 800, 900 | Body text and buttons (`AppText.sans`) |
| Rakkas | 400 | Poster titles (`AppText.poster`), and Arabic headings |

Alfa Slab One has no Arabic letters, so `AppFonts.displayFallback` sends
Arabic headings to Rakkas, the heading face of the design's Arabic website.

The files are the static TTFs Google Fonts serves for each weight
(`fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Cairo:wght@400;600;700;800;900`),
so Flutter picks a Cairo weight by `FontWeight` alone.
