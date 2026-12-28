# PrintSheetPlan

Compare two print-shop estimates for the same job when one shop bills by the printed side and another bills by the sheet. The live diagram shows which backs stay blank. Each new copy starts on a fresh sheet.

**Use it offline.** Download [PrintSheetPlan.html](https://github.com/Gigiutis/PrintSheetPlan/releases/download/v1.0.0/PrintSheetPlan.html) from [v1.0.0](https://github.com/Gigiutis/PrintSheetPlan/releases/tag/v1.0.0), save it, and open the file in a modern browser with JavaScript enabled. Everything runs inside that one file. No account, installation, PDF, printer access, telemetry or network connection is needed.

## Compare a job

1. Check the sample or choose **Start blank**. Enter the total document pages. Leave the range empty for all pages or enter a selection such as `1-3, 7, 11-14`. Each selected source page counts once, including any intentionally blank page.
2. Set the number of collated copies, pages placed on each printed side (N-up), and one-sided or two-sided printing. The diagram shows the first and last sheet of one copy. A partially filled side counts as occupied.
3. For each quote, select the billing unit, enter the same currency label, unit price, binding fee per copy and fixed fee for the whole job. Use 0 for no charge. Ask the shop what “page” means if unclear. **Unknown** and mismatched labels prevent comparison.
4. Review the arithmetic and copy the estimate or use the browser's Print command. If clipboard access is unavailable, select the displayed text and copy it yourself. The app does not store entries. Your browser, clipboard or print destination can retain the output you request.

**En español.** Abre el archivo local y elige **ES**. Escribe la cantidad total de páginas y, si corresponde, los rangos. Cada copia empieza en una hoja nueva. Confirma si te cobran por cara impresa, por hoja física o por todas las caras, incluso las que quedan en blanco. Puedes copiar el cálculo o imprimirlo desde el navegador.

## How it counts

Per copy, round selected pages divided by N-up up to get occupied sides. In duplex, round occupied sides divided by two up to get sheets. In simplex, sheets equal occupied sides. Unused backs equal twice the sheets minus occupied sides. Only then multiply each count by the number of copies.

| Two separate copies of five pages, 2-up duplex | Per copy | Whole job |
| --- | ---: | ---: |
| Source-page placements | 5 | 10 |
| Occupied sides | 3 | 6 |
| Physical sheets | 2 | 4 |
| Unused backs | 1 | 2 |
| All sides including blank backs | 4 | 8 |

The total is billable units × rate + copies × binding + one fixed fee.

* Example A charges 6 occupied sides × RD$3 + 2 × RD$10 + RD$0 = **RD$38**.
* Example B charges 4 sheets × RD$4 + 2 × RD$10 + RD$0 = **RD$36**.

B saves **RD$2**. A shop explicitly charging for both faces of every sheet would bill 8 units. All amounts in the example are fictional.

## Limits

- 1–100,000 document pages, 1–10,000 copies, and at most 100 non-overlapping range entries within 1,000 characters. Use comma-separated positive numbers and ascending inclusive ranges. Duplicate, malformed and out-of-document selections are rejected.
- N-up options are 1, 2, 4, 6, 8, 9 and 16. One standard rate per quote. This estimates arithmetic only. Confirm taxes, any toner or other surcharges, layout support, legibility and final price with the shop. No mixed-color pricing, color detection, booklet imposition or inference from documents.
- Prices and fees use integer hundredths via BigInt. Enter 0 through 999999.99 with up to two decimals, a dot or comma, and no grouping. A currency label is a three-letter code or a currency symbol optionally preceded by up to three letters. Letters are normalized to uppercase. No currency conversion or automatic identification of ambiguous symbols such as `$`.

## Build and verify

The build uses the Python 3.9+ standard library. Tests use Node.js 20+ and, for browser checks only, Chrome and a matching ChromeDriver on PATH. Run from the extracted source directory.

```sh
python3 build.py
node --test tests/model.test.js
python3 tests/browser.py
(cd dist && sha256sum -c PrintSheetPlan-SHA256SUMS.txt)
```

The build writes the HTML, a deterministic source ZIP and a SHA-256 manifest under `dist/`. The ZIP uses an explicit source list, fixed metadata and LF line endings. Rebuild the ZIP's contents to reproduce all three files. To check downloaded assets, save all three in one directory and run the checksum command in that directory.

The browser test opens the generated file with networking emulated offline, checks sample totals and error handling, exercises keyboard controls, the clipboard fallback and print styles, and checks English and Spanish layouts at five widths. Only the local test driver uses loopback. CI verifies a rebuild and compares freshly downloaded release assets with the tested build.

MIT licensed. See [LICENSE](LICENSE).
