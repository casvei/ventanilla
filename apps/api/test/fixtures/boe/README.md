# Recorded BOE responses

Basado en datos de la Agencia Estatal Boletín Oficial del Estado (<https://www.boe.es>).

These are consolidated texts, for information only and without official character. They were
shortened as listed below, and numeric character references were replaced by the characters. The
licence of the code does not cover them.

## Blocks of a law

Each file was requested once, on 2026-12-28, from
`https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/<law id>/texto/bloque/<anchor>`.

| File | Requested URL | Date | What was cut |
| --- | --- | --- | --- |
| `BOE-A-1996-4447_a32.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1996-4447/texto/bloque/a32> | 2026-12-28 | All versions but those in force from 2015-07-26 and from 2026-08-01 |
| `BOE-A-2015-11724_a307.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-2015-11724/texto/bloque/a307> | 2026-12-28 | All versions but the one in force |
| `BOE-A-2004-4214_a99.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-2004-4214/texto/bloque/a99> | 2026-12-28 | All versions but the one in force |
| `BOE-A-1995-15071_a102.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1995-15071/texto/bloque/a102> | 2026-12-28 | Nothing |
| `BOE-A-1993-25359_a8.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1993-25359/texto/bloque/a8> | 2026-12-28 | Nothing |
| `BOE-A-1999-1826_anxiv.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1999-1826/texto/bloque/anxiv> | 2026-12-28 | All versions but the one in force, and all of its paragraphs but the first ten and the last five |

## Daily summary, analysis and metadata

The recordings of the BOE watch. Each file was requested once, on 2026-12-29, with
`Accept: application/xml`. The attribution above applies to them too: they may be reused under the
BOE reuse conditions (<https://www.boe.es/informacion/aviso_legal/index.php#reutilizacion>), which
require naming the source and not altering the meaning of the content. The summary lists what the
BOE published that day; it is not a consolidated text.

| File | Requested URL | Date | What was cut |
| --- | --- | --- | --- |
| `sumario-20260730.xml` | <https://www.boe.es/datosabiertos/api/boe/sumario/20260730> | 2026-12-29 | All of sections II and V, and all of section III but `BOE-A-2026-16621`, `BOE-A-2026-16644`, `BOE-A-2026-16645` and `BOE-A-2026-16651`, chosen because their titles name no natural person. Section I is whole |
| `BOE-A-1996-4447_analisis.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1996-4447/analisis> | 2026-12-29 | Nothing |
| `BOE-A-1996-4447_metadatos.xml` | <https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-1996-4447/metadatos> | 2026-12-29 | Nothing |

## Invented answers

The other answers that the tests of the BOE watch use are invented, not recorded: the block `a46`
of `BOE-A-1996-4447`, the analysis and metadata of the other laws, and every answer in
`watch-boe.test.ts`. They are written in the tests.
