# First real pass of the watch

One run of `watch links` and one of `watch boe` over the 85 nodes of the seed graph, on 2026-12-30, with the code at `bb87450`. `watch links` ran from 08:34:46 to 08:35:13 GMT and `watch boe` from 08:35:13 to 08:35:44 GMT. Both ended with exit code 0. No observed status was written: one reading changes none. See the [contract of the watch](README.md).

## Links by host

The 60 links (50 pointers and 10 fallback links), by the result of the reading:

| Host | Links | Pages | Answer (`ok`) | Block | Fail | Outside hours |
|---|---|---|---|---|---|---|
| administracion.gob.es | 2 | 2 | 0 | 0 | 0 | 2 |
| clave.gob.es | 1 | 1 | 1 | 0 | 0 | 0 |
| portal.seg-social.gob.es | 9 | 4 | 9 | 0 | 0 | 0 |
| sede.agenciatributaria.gob.es | 10 | 8 | 10 | 0 | 0 | 0 |
| www.boe.es | 21 | 8 | 20 | 0 | 1 (`unavailable`) | 0 |
| www.consorseguros.es | 1 | 1 | 0 | 1 (`robots.txt`) | 0 | 0 |
| www.dgt.es | 12 | 3 | 2 | 0 | 10 (`zone_missing`) | 0 |
| www.sede.fnmt.gob.es | 3 | 2 | 3 | 0 | 0 | 0 |
| www.seg-social.es | 1 | 1 | 1 | 0 | 0 | 0 |
| Total | 60 | 30 | 46 | 1 | 11 | 2 |

## Pointers outside their hours

The pass ran after 06:45 GMT, and administracion.gob.es accepts visits from 01:00 to 06:45 GMT. Its 2 pointers were outside their hours and were not requested. They are not broken.

## What failed or was blocked

- www.dgt.es: its pages answer, but none of the 10 zones is in them. The 2 `ok` are its fallback links, which ask for no zone. The watch took it as one outage of the host and counted none of its 12 readings, so `watch status` shows them under `no counted reading`, with the 2 of administracion.gob.es: 14 in all.
- The DGT page whose zone is measured in [the measurements](../sources/measurements.md) was not read: it has not answered with its content since 2026-12-29.
- www.boe.es, `https://www.boe.es/buscar/act.php?id=BOE-A-2004-18911` with `css:h3.documento-tit`: the link is good. The page answers 200 and has the zone, but it weighs 9,991,168 bytes and the reader accepted 5,242,880 (`SOURCE_MAX_BYTES`) in this pass. It is a limit of the reader, not a broken link. The limit was raised afterwards, to 16 MiB, so that page is no longer refused for its size. The other pointer to that law, `boe:a2`, is read through the API and is `ok`.
- www.consorseguros.es: its `robots.txt` disallows the page, a fallback link. It has to be checked by hand.

`watch boe` read 13 summaries and found no change to a linked article.

## What the watch cannot see

- The page of www.consorseguros.es that `robots.txt` disallows.
- The entries of [`manual-checks.yaml`](../sources/manual-checks.yaml): `dgt-fee-4-1` and `dgt-fee-1-5`, whose amounts are filled in by script.
