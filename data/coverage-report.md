# Data coverage report

Counts from the data files: vehicles.js (models and engine rows), data/specs (extra cardata.wiki spec rows), data/oem-diagrams.json (OEM diagrams with part numbers), data/oem-parts-extra (OEM part numbers taken from diagrams) and data/oem-parts.json (base parts).

- Makes in the vehicle database: 234
- Makes with extra spec rows: 142 (32,580 rows)
- Makes with OEM diagrams: 51 (11,535 diagrams)
- Makes with OEM part numbers from diagrams: 121 (151,599 rows)
- Total models: 3,995, engine rows: 38,440

Missing values count only the rows in vehicles.js. Body type is not in most cardata.wiki files, so it stays empty for many rows.

| Make | Models | Engines | Extra specs | Diagrams | Extra OEM parts | Base parts | Missing key fields |
|---|---:|---:|---:|---:|---:|---:|---|
| Mazda | 39 | 532 | 822 | 883 | 12509 | 6 | wt: 22, z100: 135, ts: 119, fe: 50, cc: 10, nm: 6, drive: 28, hp: 2, wb: 3, fuel: 4, trans: 5, len: 5, wid: 5, ht: 5 |
| Subaru | 29 | 302 | 236 | 855 | 7164 | 2 | z100: 83, fe: 40, wid: 17, cc: 20, nm: 13, trans: 6, drive: 32, ts: 90, len: 18, ht: 15, wt: 20, wb: 6, hp: 1 |
| Volvo | 51 | 1082 | 1055 | 696 | 5244 | 14 | fe: 81, z100: 63, ts: 64, cc: 31, nm: 81, drive: 102, wt: 60, len: 57, wid: 57, ht: 57, wb: 57, trans: 4, hp: 5, fuel: 11 |
| MINI | 10 | 286 | 309 | 638 | 2778 | 8 | cc: 11, nm: 8, fe: 9, ts: 7, len: 11, wid: 11, ht: 11, wt: 8, wb: 6, hp: 1, trans: 3, drive: 2 |
| SEAT | 29 | 839 | 654 | 619 | 5068 | 32 | fe: 60, z100: 35, ts: 28, nm: 23, cc: 11, wt: 4, ht: 8, len: 5, wid: 6, trans: 16, drive: 2, fuel: 3, wb: 1 |
| Honda | 52 | 714 | 595 | 599 | 9680 | 12 | z100: 208, ts: 178, fe: 62, drive: 21, cc: 11, wt: 23, len: 18, wid: 20, ht: 20, wb: 16, hp: 3, nm: 18, trans: 3, fuel: 8 |
| Škoda | 36 | 859 | 723 | 574 | 5245 | 55 | cc: 64, fe: 94, wt: 35, wb: 32, nm: 36, hp: 7, trans: 4, z100: 57, ts: 54, drive: 27, len: 12, wid: 14, ht: 19, fuel: 7 |
| Suzuki | 25 | 302 | 273 | 456 | 7404 | 10 | z100: 61, fe: 13, ts: 35, wb: 12, wt: 7, fuel: 3, drive: 29, nm: 4, len: 2, wid: 2, ht: 2, hp: 1, trans: 1, cc: 4 |
| Hyundai | 51 | 1091 | 1045 | 442 | 5666 | 25 | z100: 265, ts: 258, fe: 164, wt: 136, nm: 82, drive: 90, len: 84, wid: 83, ht: 84, wb: 74, fuel: 19, cc: 107, trans: 34, hp: 22 |
| Infiniti | 22 | 178 | 158 | 408 | 5521 | 0 | z100: 89, ts: 86, wt: 10, fe: 15, nm: 3, cc: 2, len: 2, wid: 2, ht: 2, wb: 1, drive: 1 |
| Lexus | 22 | 225 | 403 | 360 | 1412 | 4 | fuel: 3, nm: 27, ts: 44, z100: 28, fe: 39, wt: 28, len: 18, wid: 18, ht: 18, wb: 12, cc: 22, trans: 2, drive: 12, hp: 1 |
| Audi | 78 | 2318 | 2015 | 337 | 6779 | 96 | drive: 161, cc: 95, hp: 31, nm: 45, trans: 27, z100: 26, ts: 44, fe: 109, wt: 22, len: 21, wid: 30, ht: 29, wb: 12, fuel: 2 |
| Kia | 47 | 782 | 714 | 329 | 4522 | 24 | z100: 250, ts: 237, fe: 152, drive: 38, cc: 75, nm: 76, len: 60, wid: 66, ht: 61, wt: 89, wb: 35, trans: 10, hp: 2 |
| Toyota | 69 | 1226 | 1121 | 321 | 3927 | 15 | cc: 41, trans: 15, drive: 45, z100: 363, ts: 379, fe: 111, len: 33, wid: 35, ht: 33, wb: 26, wt: 75, nm: 55, hp: 9, fuel: 20 |
| Ford | 85 | 1947 | 1503 | 281 | 5202 | 26 | wb: 45, hp: 34, nm: 66, z100: 536, ts: 456, fe: 344, cc: 59, wt: 76, drive: 87, len: 21, wid: 47, ht: 57, fuel: 4, trans: 12 |
| Renault | 65 | 1381 | 1308 | 275 | 2038 | 21 | z100: 95, fe: 130, ts: 90, cc: 67, wb: 6, hp: 14, trans: 21, wt: 20, len: 22, wid: 24, ht: 22, nm: 34, drive: 8, fuel: 1 |
| Mitsubishi | 28 | 443 | 348 | 270 | 4064 | 11 | z100: 138, fe: 82, ts: 101, wt: 14, nm: 2, drive: 22, fuel: 1, cc: 8, hp: 3, trans: 1, len: 8, wid: 11, ht: 11, wb: 5 |
| Volkswagen | 81 | 2285 | 1752 | 266 | 5268 | 2622 | z100: 165, ts: 118, fe: 213, wt: 31, cc: 83, len: 62, wid: 60, ht: 60, nm: 48, drive: 139, trans: 22, wb: 13, fuel: 37, hp: 15 |
| SsangYong | 10 | 91 | 83 | 252 | 6049 | 2 | z100: 43, ts: 6, fe: 6, wt: 1, drive: 8, cc: 1, len: 1, wid: 1, ht: 1 |
| BMW | 65 | 2585 | 2498 | 248 | 1834 | 1720 | wt: 19, z100: 15, fuel: 14, drive: 49, fe: 59, ts: 16, wid: 15, ht: 17, nm: 34, wb: 9, len: 14, cc: 45, trans: 6, hp: 8 |
| Opel | 50 | 1420 | 1164 | 216 | 2204 | 16 | cc: 36, fe: 71, nm: 26, trans: 10, drive: 27, z100: 81, ht: 41, ts: 81, len: 22, wid: 30, wb: 22, wt: 5, hp: 3, fuel: 1 |
| Nissan | 58 | 772 | 708 | 169 | 2636 | 13 | z100: 194, ts: 179, fe: 107, wt: 37, cc: 43, trans: 15, hp: 7, drive: 26, wid: 18, nm: 11, len: 17, ht: 19, wb: 12, fuel: 3 |
| Jaguar | 19 | 281 | 240 | 168 | 2694 | 1 | fe: 20, drive: 15, len: 14, wid: 14, ht: 14, fuel: 4, cc: 10, nm: 3, ts: 10, wt: 8, wb: 8, z100: 6 |
| Peugeot | 55 | 1054 | 961 | 167 | 1928 | 27 | fe: 64, ht: 5, cc: 26, nm: 30, wt: 10, len: 11, z100: 53, ts: 50, wb: 5, trans: 2, fuel: 2, drive: 2, wid: 7 |
| Vauxhall | 33 | 449 | 465 | 163 | 1558 | 4 | wt: 28, nm: 4, drive: 5, z100: 26, ts: 16, len: 3, wid: 15, ht: 3, wb: 6, cc: 6, fe: 14, fuel: 1 |
| Citroën | 52 | 880 | 816 | 161 | 1926 | 25 | z100: 32, cc: 11, hp: 1, nm: 30, trans: 2, drive: 5, ts: 22, fe: 33, wb: 8, wt: 33, wid: 6, ht: 12, len: 5 |
| Dacia | 28 | 283 | 363 | 148 | 1431 | 21 | wt: 8, nm: 24, wb: 5, wid: 23, cc: 18, z100: 71, ts: 38, fe: 37, len: 12, ht: 12, fuel: 4, trans: 3, drive: 3, hp: 6 |
| Sea-Doo | 24 | 24 | 0 | 96 | 2712 | 0 | fuel: 24, cc: 24, hp: 24, nm: 24, trans: 24, drive: 24, z100: 24, ts: 24, fe: 24, wt: 24, len: 24, wid: 24, ht: 24, wb: 24 |
| Dodge | 24 | 363 | 259 | 80 | 1057 | 0 | z100: 265, ts: 259, fe: 46, len: 2, wid: 2, ht: 2, wb: 2, cc: 2, nm: 3, trans: 3, drive: 11, wt: 13 |
| Jeep | 14 | 305 | 243 | 80 | 1046 | 0 | cc: 22, nm: 5, fe: 40, z100: 124, ts: 126, drive: 57, fuel: 2, len: 16, wid: 16, ht: 16, wb: 10, wt: 3, trans: 3 |
| Ram | 3 | 133 | 118 | 80 | 689 | 0 | z100: 131, ts: 132, fe: 91, wt: 11, len: 3, wid: 21, ht: 3, wb: 3, cc: 3, nm: 2, trans: 2 |
| Yamaha | 12 | 12 | 0 | 68 | 1782 | 0 | fuel: 12, cc: 12, hp: 12, nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12 |
| Suzuki Marine | 12 | 12 | 0 | 67 | 1014 | 0 | fuel: 12, cc: 12, hp: 12, nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12 |
| Kawasaki | 14 | 14 | 0 | 66 | 1057 | 0 | fuel: 14, cc: 14, hp: 14, nm: 14, trans: 14, drive: 14, z100: 14, ts: 14, fe: 14, wt: 14, len: 14, wid: 14, ht: 14, wb: 14 |
| Honda Motorcycles | 11 | 11 | 0 | 66 | 1358 | 0 | fuel: 11, cc: 11, hp: 11, nm: 11, trans: 11, drive: 11, z100: 11, ts: 11, fe: 11, wt: 11, len: 11, wid: 11, ht: 11, wb: 11 |
| Suzuki Motorcycles | 12 | 12 | 0 | 65 | 959 | 0 | fuel: 12, cc: 12, hp: 12, nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12 |
| Chrysler | 17 | 185 | 153 | 64 | 757 | 0 | z100: 57, ts: 55, drive: 10, fe: 9, wt: 8, len: 3, wid: 5, ht: 3, wb: 3, cc: 1, nm: 1 |
| Yamaha Marine | 16 | 16 | 0 | 64 | 1618 | 0 | fuel: 16, cc: 16, hp: 16, nm: 16, trans: 16, drive: 16, z100: 16, ts: 16, fe: 16, wt: 16, len: 16, wid: 16, ht: 16, wb: 16 |
| Tohatsu | 10 | 10 | 0 | 60 | 1894 | 0 | fuel: 10, cc: 10, hp: 10, nm: 10, trans: 10, drive: 10, z100: 10, ts: 10, fe: 10, wt: 10, len: 10, wid: 10, ht: 10, wb: 10 |
| Johnson | 9 | 9 | 0 | 54 | 1078 | 0 | fuel: 9, cc: 9, hp: 9, nm: 9, trans: 9, drive: 9, z100: 9, ts: 9, fe: 9, wt: 9, len: 9, wid: 9, ht: 9, wb: 9 |
| Rolls-Royce | 16 | 53 | 52 | 49 | 585 | 0 | nm: 19, fe: 24, hp: 12, trans: 4, drive: 1, z100: 10, ts: 3, wt: 7, len: 4, wid: 6, ht: 9, wb: 4, cc: 6 |
| Fiat | 72 | 920 | 741 | 48 | 494 | 20 | cc: 32, nm: 29, drive: 26, fe: 100, len: 34, wid: 37, ht: 36, trans: 14, z100: 75, ts: 35, wt: 29, wb: 28, fuel: 1, hp: 1 |
| Evinrude | 12 | 12 | 0 | 40 | 1258 | 0 | fuel: 12, cc: 12, hp: 12, nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12 |
| Force | 6 | 6 | 0 | 36 | 945 | 0 | fuel: 6, cc: 6, hp: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| MerCruiser | 6 | 6 | 0 | 36 | 672 | 0 | fuel: 6, cc: 6, hp: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| Mercury Marine | 6 | 6 | 0 | 36 | 672 | 0 | fuel: 6, cc: 6, hp: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| Mariner | 6 | 6 | 0 | 25 | 458 | 0 | fuel: 6, cc: 6, hp: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| Victory Motorcycles | 6 | 6 | 0 | 24 | 390 | 0 | fuel: 6, cc: 6, hp: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| Husaberg | 2 | 2 | 0 | 12 | 319 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Kymco | 2 | 2 | 0 | 12 | 241 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| BRP Can-Am | 1 | 1 | 0 | 6 | 199 | 0 | fuel: 1, cc: 1, hp: 1, nm: 1, trans: 1, drive: 1, z100: 1, ts: 1, fe: 1, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| Mercedes-Benz | 88 | 2499 | 2430 | 0 | 15 | 115 | z100: 163, ts: 91, len: 172, wid: 166, ht: 193, trans: 67, wt: 178, wb: 118, cc: 68, fe: 185, nm: 115, fuel: 35, drive: 62, hp: 8 |
| Chevrolet | 56 | 902 | 781 | 0 | 21 | 0 | z100: 525, ts: 520, fe: 239, cc: 62, drive: 40, hp: 9, trans: 14, wt: 52, wb: 16, len: 21, wid: 31, ht: 21, nm: 8, fuel: 4 |
| Porsche | 98 | 936 | 511 | 0 | 33 | 26 | cc: 88, nm: 18, drive: 195, fe: 215, z100: 50, wb: 5, ht: 13, ts: 43, len: 8, wid: 7, wt: 4, fuel: 11, hp: 39, trans: 46 |
| Alfa Romeo | 43 | 496 | 367 | 0 | 1 | 16 | nm: 20, z100: 25, ts: 17, fe: 24, wt: 18, wb: 11, drive: 15, ht: 12, len: 11, wid: 11, cc: 4, trans: 1 |
| Holden | 31 | 342 | 286 | 0 | 0 | 0 | ts: 141, z100: 152, fe: 86, wt: 38, len: 13, wid: 13, ht: 13, wb: 21, nm: 9, drive: 14, hp: 7, trans: 7, cc: 2 |
| Saab | 13 | 310 | 284 | 0 | 0 | 0 | z100: 2, fe: 2 |
| Land Rover | 16 | 478 | 222 | 0 | 35 | 1 | fe: 25, drive: 244, wt: 1, z100: 2, wid: 19, fuel: 14, nm: 9, len: 6, ht: 6, cc: 3, trans: 1 |
| Lancia | 27 | 247 | 215 | 0 | 0 | 0 | fe: 19, nm: 8, trans: 5, z100: 15, ts: 7, wt: 9, len: 5, wid: 10, ht: 5, wb: 7, drive: 4, cc: 1 |
| GMC | 21 | 232 | 201 | 0 | 0 | 0 | z100: 204, ts: 186, fe: 71, wt: 35, cc: 13, nm: 7, trans: 3, len: 4, wid: 24, ht: 5, wb: 3, hp: 1, fuel: 1, drive: 5 |
| Cadillac | 38 | 294 | 182 | 0 | 25 | 0 | z100: 116, ts: 121, fe: 73, drive: 30, wt: 25, cc: 42, trans: 9, len: 5, wid: 5, ht: 5, wb: 11, nm: 5, hp: 3 |
| Ferrari | 56 | 155 | 158 | 0 | 0 | 0 | len: 4, fe: 33, drive: 6, nm: 2, wt: 2, wid: 3, ht: 1, cc: 1, trans: 1, wb: 2 |
| Mercedes-AMG | 26 | 167 | 140 | 0 | 0 | 0 | wt: 51, len: 44, wid: 44, ht: 44, wb: 39, fuel: 4, fe: 24, drive: 8, cc: 11, z100: 6, ts: 6, nm: 12, trans: 5 |
| Genesis | 8 | 74 | 130 | 0 | 0 | 0 | z100: 47, ts: 44, nm: 10, wt: 11, len: 4, wid: 4, ht: 4, wb: 1, drive: 5, fe: 23, cc: 14, trans: 5, hp: 5 |
| Pontiac | 18 | 133 | 128 | 0 | 0 | 0 | z100: 102, ts: 69, fe: 62, nm: 11, ht: 8, wt: 22, hp: 1, trans: 1, wb: 1, drive: 1 |
| MG | 17 | 100 | 125 | 0 | 15 | 0 | fe: 25, cc: 20, nm: 14, wt: 10, ts: 7, wb: 8, trans: 5, drive: 2, z100: 7, len: 3, wid: 3, ht: 3, hp: 1 |
| Aston Martin | 41 | 183 | 121 | 0 | 0 | 0 | wt: 10, fe: 69, cc: 14, ts: 11, len: 14, wid: 14, ht: 15, wb: 10, drive: 5, z100: 8, trans: 7, nm: 11 |
| Lincoln | 15 | 152 | 118 | 0 | 12 | 0 | z100: 95, ts: 88, fe: 27, cc: 16, drive: 8, nm: 3, wb: 2, wt: 2, wid: 7, ht: 1 |
| Acura | 19 | 123 | 114 | 0 | 9 | 0 | z100: 70, ts: 65, fe: 12, wt: 10, cc: 9, drive: 2, len: 1, wid: 1, ht: 1, wb: 1, nm: 6, trans: 2 |
| Buick | 19 | 106 | 110 | 0 | 15 | 0 | z100: 72, ts: 57, nm: 6, fe: 18, ht: 11, cc: 11, wt: 14, len: 10, wid: 10, wb: 10, trans: 1, drive: 1, fuel: 1, hp: 1 |
| Lotus | 14 | 79 | 103 | 0 | 0 | 0 | fe: 37, len: 6, wid: 6, ht: 6, wb: 4, z100: 17, ts: 1, cc: 4, nm: 4, wt: 5 |
| Smart | 12 | 120 | 101 | 0 | 1 | 0 | cc: 19, fe: 19, hp: 1, z100: 6, ts: 2, nm: 1, trans: 9, wid: 1 |
| Maserati | 19 | 100 | 94 | 0 | 1 | 0 | fe: 32, wt: 10, cc: 6, nm: 6, trans: 10, z100: 10, ts: 7, len: 6, wid: 6, ht: 6, wb: 6, drive: 5, hp: 1 |
| Bentley | 15 | 136 | 92 | 0 | 9 | 0 | cc: 11, drive: 43, z100: 6, ts: 7, fe: 14, wt: 4, len: 11, wid: 11, ht: 10, wb: 3, nm: 7, hp: 2, trans: 1 |
| Daewoo | 16 | 97 | 91 | 0 | 0 | 0 | z100: 16, wt: 3, ts: 8, fe: 4 |
| Lamborghini | 22 | 90 | 88 | 0 | 1 | 0 | nm: 7, fe: 32, z100: 3, hp: 1, wt: 2, drive: 3, trans: 1, ts: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| DS | 9 | 81 | 86 | 0 | 0 | 0 | z100: 12, ts: 12, fe: 17, wt: 27, cc: 13, nm: 14, wb: 2, trans: 1, hp: 1, ht: 3 |
| Rover | 1 | 3 | 84 | 0 | 0 | 0 | cc: 2, nm: 2, trans: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Isuzu | 10 | 72 | 70 | 0 | 1 | 0 | fe: 8, z100: 28, ts: 15, drive: 2, nm: 2, wt: 6 |
| Tesla | 7 | 51 | 64 | 0 | 4 | 0 | cc: 51, nm: 25, fe: 51, hp: 5, trans: 11, z100: 3, ts: 3, wt: 5, ht: 5, drive: 4, wb: 3, len: 2, wid: 2 |
| Daihatsu | 17 | 71 | 56 | 0 | 0 | 0 | z100: 11, ts: 6, fe: 8, wt: 9, wb: 2 |
| Alpine | 4 | 25 | 56 | 0 | 0 | 0 | trans: 1, drive: 3, z100: 5, ts: 1, fe: 13, wt: 2, len: 5, wid: 5, ht: 5, wb: 2, nm: 6, cc: 7 |
| Maybach | 3 | 7 | 53 | 0 | 0 | 0 | - |
| Proton | 14 | 43 | 42 | 0 | 0 | 0 | z100: 9, ts: 10, fe: 9, wt: 1 |
| Tata | 11 | 40 | 40 | 0 | 0 | 0 | z100: 23, ts: 20, fe: 36, wt: 14 |
| Lada | 9 | 38 | 40 | 0 | 0 | 0 | - |
| Bugatti | 10 | 18 | 39 | 0 | 0 | 0 | ts: 1, fe: 8, wt: 3, len: 4, wid: 4, ht: 4, wb: 3, cc: 3, nm: 1, trans: 2, drive: 3, z100: 2, fuel: 1 |
| Morgan | 11 | 28 | 36 | 0 | 0 | 0 | hp: 2, wb: 3, fe: 1, len: 1, wid: 1, ht: 1 |
| KGM | 6 | 27 | 35 | 0 | 0 | 0 | hp: 1, nm: 1, z100: 18, ts: 3, fe: 7, wt: 6, wb: 3, cc: 5, wid: 1, ht: 1 |
| McLaren | 21 | 33 | 34 | 0 | 0 | 0 | nm: 6, trans: 4, drive: 5, z100: 4, ts: 3, fe: 12, wt: 3, len: 5, wid: 9, ht: 8, wb: 4, cc: 3 |
| TVR | 10 | 43 | 33 | 0 | 0 | 0 | fe: 15, wt: 1, hp: 1, nm: 1 |
| Mercury | 10 | 33 | 31 | 0 | 0 | 0 | z100: 21, ts: 16 |
| Plymouth | 6 | 27 | 31 | 0 | 0 | 0 | z100: 22, ts: 7, fe: 4, cc: 2, trans: 2, wt: 2, wb: 3, nm: 1 |
| Cupra | 8 | 64 | 30 | 0 | 0 | 3 | cc: 17, fe: 35, hp: 4, drive: 5, trans: 9, z100: 8, ts: 10, wt: 17, len: 10, wid: 10, ht: 10, wb: 8, fuel: 1, nm: 4 |
| BYD | 8 | 28 | 27 | 0 | 35 | 0 | cc: 25, fe: 23, nm: 7, ts: 6, wt: 6, wid: 6, ht: 6, wb: 6, trans: 4, drive: 4, z100: 4, len: 4 |
| Bristol | 7 | 19 | 27 | 0 | 0 | 0 | nm: 1, fe: 4 |
| Saturn | 8 | 26 | 24 | 0 | 0 | 0 | z100: 17, ts: 22, fe: 4, wt: 2 |
| Oldsmobile | 7 | 19 | 23 | 0 | 0 | 0 | z100: 14, ts: 7, fe: 8, hp: 1, nm: 1, trans: 1, wt: 1, wb: 1 |
| Maxus | 28 | 36 | 21 | 0 | 4 | 0 | z100: 35, ts: 32, fe: 36, len: 30, wid: 33, ht: 33, cc: 34, nm: 27, trans: 24, drive: 24, wt: 25, wb: 25 |
| XPeng | 5 | 26 | 21 | 0 | 4 | 0 | cc: 26, nm: 12, fe: 26, ts: 3, hp: 6, trans: 3, drive: 1, wb: 2, wt: 4 |
| Perodua | 5 | 24 | 20 | 0 | 0 | 0 | z100: 24, ts: 24, fe: 2 |
| Jaecoo | 7 | 7 | 20 | 0 | 0 | 0 | fuel: 7, hp: 7, nm: 7, trans: 7, drive: 7, z100: 7, ts: 7, fe: 7, wt: 7, len: 7, wid: 7, ht: 7, wb: 7 |
| Caterham | 8 | 29 | 19 | 0 | 0 | 0 | fe: 24, len: 6, wid: 6, ht: 21, wb: 8, nm: 3, ts: 3, cc: 2 |
| Scion | 8 | 23 | 19 | 0 | 0 | 0 | z100: 11, ts: 13, fe: 1 |
| Polestar | 5 | 19 | 18 | 0 | 0 | 0 | cc: 19, trans: 8, z100: 1, ts: 1, fe: 19, hp: 3, drive: 1, len: 4, wid: 2, ht: 2, wt: 4, wb: 5 |
| Chery | 3 | 19 | 17 | 0 | 24 | 0 | wt: 3, cc: 1, nm: 1, ts: 6 |
| NIO | 6 | 19 | 17 | 0 | 2 | 0 | cc: 19, fe: 19, nm: 3, trans: 3, wb: 3, wt: 8, drive: 2, z100: 2, ts: 2, len: 2, wid: 2, ht: 2 |
| Omoda | 1 | 2 | 17 | 0 | 0 | 0 | wt: 2, nm: 1 |
| FSO | 6 | 17 | 16 | 0 | 0 | 0 | hp: 3, nm: 2, z100: 3, ts: 3, fe: 3, wt: 4, len: 3, wid: 3, ht: 3, wb: 3 |
| Eagle | 3 | 14 | 14 | 0 | 0 | 0 | z100: 14, ts: 13, wt: 5, fe: 4 |
| Aro | 3 | 13 | 14 | 0 | 0 | 0 | z100: 7, fe: 7, nm: 2, trans: 2, len: 2, wid: 2, ht: 2, wb: 2, wt: 1 |
| Ineos | 1 | 4 | 14 | 0 | 0 | 0 | fe: 3, wt: 4, z100: 2 |
| Koenigsegg | 11 | 17 | 13 | 0 | 0 | 0 | fe: 6, cc: 3, nm: 2, z100: 4, ts: 4, trans: 1, drive: 1, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| Wiesmann | 6 | 15 | 12 | 0 | 0 | 0 | trans: 1 |
| Abarth | 6 | 14 | 12 | 0 | 0 | 0 | nm: 6, trans: 2, drive: 6, z100: 6, ts: 6, fe: 9, wt: 6, len: 6, wid: 6, ht: 6, wb: 6, cc: 7 |
| Hummer | 8 | 12 | 12 | 0 | 5 | 0 | fe: 9, z100: 4, ts: 2 |
| Maruti Suzuki | 9 | 12 | 12 | 0 | 0 | 0 | z100: 7, ts: 5, fe: 7, wt: 2 |
| Pagani | 7 | 17 | 11 | 0 | 0 | 0 | z100: 4, ts: 5, fe: 12, len: 3, wid: 3, ht: 3, nm: 1, trans: 1, drive: 1, wt: 1, wb: 2 |
| Ariel | 2 | 11 | 11 | 0 | 0 | 0 | z100: 1, fe: 4, len: 2, wid: 2, ht: 2, wb: 2 |
| Geely | 5 | 10 | 10 | 0 | 18 | 0 | z100: 8, ts: 2, cc: 1, nm: 1, fe: 1, wt: 3 |
| Mahindra | 4 | 10 | 10 | 0 | 0 | 0 | z100: 10, ts: 10, fe: 7, wt: 8 |
| Qoros | 2 | 10 | 10 | 0 | 0 | 0 | drive: 1, z100: 1, ts: 1, fe: 1, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| AC | 3 | 9 | 10 | 0 | 0 | 0 | z100: 6, ts: 4, fe: 4, wt: 2 |
| Bufori | 3 | 5 | 10 | 0 | 0 | 0 | fe: 4, wt: 2, wb: 1 |
| Datsun | 4 | 11 | 9 | 0 | 0 | 0 | z100: 4, ts: 4, fe: 2, wt: 3 |
| GWM | 4 | 9 | 9 | 0 | 0 | 0 | nm: 3, drive: 3, z100: 4, ts: 4, wt: 4, len: 3, wid: 3, ht: 4, wb: 3, cc: 5, fe: 4 |
| Hindustan | 3 | 9 | 9 | 0 | 0 | 0 | z100: 9, ts: 7, fe: 7, wt: 1, ht: 2 |
| Rivian | 3 | 14 | 7 | 0 | 0 | 0 | cc: 14, trans: 11, fe: 14, wt: 4, drive: 4, nm: 3, ts: 3 |
| DR | 4 | 7 | 7 | 0 | 0 | 0 | fuel: 1 |
| Farizon | 2 | 7 | 7 | 0 | 0 | 0 | cc: 7, z100: 7, fe: 7, wt: 7, wid: 7, wb: 7, ht: 4, len: 3, hp: 2, nm: 2, drive: 2, ts: 2 |
| Samsung | 3 | 7 | 7 | 0 | 0 | 0 | nm: 1, z100: 3, ts: 3, fe: 3, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| Panoz | 5 | 11 | 6 | 0 | 0 | 0 | nm: 3, z100: 2, ts: 2, fe: 4, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| Donkervoort | 2 | 7 | 6 | 0 | 0 | 0 | fe: 5, nm: 1, z100: 1 |
| Marussia | 2 | 6 | 6 | 0 | 0 | 0 | z100: 4, fe: 6, wb: 6 |
| Spyker | 5 | 6 | 6 | 0 | 0 | 0 | fe: 5, hp: 2 |
| VinFast | 2 | 6 | 6 | 0 | 0 | 0 | cc: 6, fe: 6, wt: 2 |
| Zender | 6 | 6 | 6 | 0 | 0 | 0 | fe: 6, wb: 5, len: 3, wid: 3, ht: 3, hp: 1, nm: 1 |
| Zenvo | 4 | 6 | 5 | 0 | 0 | 0 | cc: 3, nm: 3, fe: 5, trans: 1, fuel: 1 |
| Leapmotor | 3 | 5 | 5 | 0 | 3 | 0 | cc: 3, fe: 5 |
| Lucid | 2 | 5 | 5 | 0 | 0 | 0 | cc: 5, nm: 5, trans: 5, fe: 5, wt: 5, drive: 1, ts: 1 |
| Santana | 4 | 5 | 5 | 0 | 0 | 0 | z100: 5, wt: 1, wb: 1 |
| Fisker | 2 | 4 | 4 | 0 | 0 | 0 | cc: 3, nm: 3, trans: 3, ts: 3, fe: 3, wt: 3 |
| KTM | 1 | 4 | 4 | 0 | 0 | 0 | - |
| DMC | 1 | 3 | 3 | 0 | 0 | 0 | z100: 2, wt: 2 |
| Deepal | 1 | 2 | 3 | 0 | 0 | 0 | fe: 2, wt: 2, cc: 1 |
| Karma | 2 | 4 | 2 | 0 | 0 | 0 | nm: 2, trans: 4, fe: 4, wt: 4, drive: 1, fuel: 1 |
| Saleen | 2 | 3 | 2 | 0 | 0 | 0 | fe: 2 |
| Artega | 2 | 2 | 2 | 0 | 0 | 0 | cc: 1, nm: 1, fe: 1 |
| Aurus | 1 | 2 | 2 | 0 | 0 | 0 | - |
| BAC | 1 | 2 | 2 | 0 | 0 | 0 | nm: 1, trans: 2, fe: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Gordon Murray Automotive | 2 | 2 | 2 | 0 | 0 | 0 | z100: 2, ts: 2, fe: 2 |
| LEVC | 2 | 2 | 2 | 0 | 0 | 0 | z100: 2, fe: 2, wt: 1 |
| Pininfarina | 2 | 2 | 2 | 0 | 0 | 0 | cc: 2, nm: 2, trans: 1, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2, ts: 1 |
| Skywell | 1 | 2 | 2 | 0 | 0 | 0 | cc: 2, fe: 2 |
| Lightyear | 2 | 2 | 1 | 0 | 0 | 0 | cc: 2, nm: 2, trans: 1, fe: 2, wb: 2, z100: 1, ts: 1, wt: 1, len: 1, wid: 1, ht: 1 |
| Noble | 1 | 2 | 1 | 0 | 0 | 0 | hp: 1, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Rimac | 2 | 2 | 1 | 0 | 0 | 0 | cc: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Ginetta | 1 | 1 | 1 | 0 | 0 | 0 | nm: 1, z100: 1, ts: 1, fe: 1, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| GTA | 1 | 1 | 1 | 0 | 0 | 0 | fe: 1 |
| Munro | 1 | 1 | 1 | 0 | 0 | 0 | cc: 1, fe: 1, wt: 1, len: 1, wid: 1, ht: 1, wb: 1 |
| Austin | 89 | 188 | 0 | 0 | 0 | 0 | fuel: 186, hp: 188, nm: 188, trans: 188, drive: 188, z100: 188, ts: 188, fe: 188, wt: 188, len: 188, wid: 188, ht: 188, wb: 188 |
| Alpina | 101 | 165 | 0 | 0 | 0 | 0 | fuel: 32, hp: 32, nm: 165, trans: 165, drive: 165, z100: 165, ts: 165, fe: 165, wt: 165, len: 165, wid: 165, ht: 165, wb: 165 |
| Morris | 33 | 82 | 0 | 0 | 0 | 0 | fuel: 82, hp: 82, nm: 82, trans: 82, drive: 82, z100: 82, ts: 82, fe: 82, wt: 82, len: 82, wid: 82, ht: 82, wb: 82 |
| DFSK | 36 | 75 | 0 | 0 | 0 | 0 | nm: 75, trans: 75, drive: 75, z100: 75, ts: 75, fe: 75, wt: 75, len: 75, wid: 75, ht: 75, wb: 75, fuel: 12, hp: 11, cc: 10 |
| Polaris | 58 | 69 | 0 | 0 | 0 | 0 | fuel: 69, hp: 69, nm: 69, trans: 69, drive: 69, z100: 69, ts: 69, fe: 69, wt: 69, len: 69, wid: 69, ht: 69, wb: 69 |
| Daimler | 26 | 60 | 0 | 0 | 0 | 0 | fuel: 60, hp: 60, nm: 60, trans: 60, drive: 60, z100: 60, ts: 60, fe: 60, wt: 60, len: 60, wid: 60, ht: 60, wb: 60 |
| Haval | 31 | 58 | 0 | 0 | 26 | 0 | fuel: 58, cc: 58, hp: 58, nm: 58, trans: 58, drive: 58, z100: 58, ts: 58, fe: 58, wt: 58, len: 58, wid: 58, ht: 58, wb: 58 |
| Westfield | 12 | 57 | 0 | 0 | 0 | 0 | fuel: 56, hp: 56, nm: 57, trans: 57, drive: 57, z100: 57, ts: 57, fe: 57, wt: 57, len: 57, wid: 57, ht: 57, wb: 57 |
| Changan | 43 | 49 | 0 | 0 | 20 | 0 | fuel: 49, cc: 49, hp: 49, nm: 49, trans: 49, drive: 49, z100: 49, ts: 49, fe: 49, wt: 49, len: 49, wid: 49, ht: 49, wb: 49 |
| Ligier | 25 | 44 | 0 | 0 | 0 | 0 | fuel: 44, hp: 44, nm: 44, trans: 44, drive: 44, z100: 44, ts: 44, fe: 44, wt: 44, len: 44, wid: 44, ht: 44, wb: 44, cc: 2 |
| Aixam | 25 | 34 | 0 | 0 | 0 | 0 | fuel: 34, hp: 34, nm: 34, trans: 34, drive: 34, z100: 34, ts: 34, fe: 34, wt: 34, len: 34, wid: 34, ht: 34, wb: 34, cc: 1 |
| Great Wall | 26 | 33 | 0 | 0 | 7 | 0 | fuel: 33, cc: 33, hp: 33, nm: 33, trans: 33, drive: 33, z100: 33, ts: 33, fe: 33, wt: 33, len: 33, wid: 33, ht: 33, wb: 33 |
| Reliant | 14 | 29 | 0 | 0 | 0 | 0 | nm: 29, trans: 29, drive: 29, z100: 29, ts: 29, fe: 29, wt: 29, len: 29, wid: 29, ht: 29, wb: 29, fuel: 27, hp: 27 |
| Aeronca | 25 | 25 | 0 | 0 | 46 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Airbus | 25 | 25 | 0 | 0 | 200 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Beechcraft | 25 | 25 | 0 | 0 | 272 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Bell | 25 | 25 | 0 | 0 | 288 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Boeing | 25 | 25 | 0 | 0 | 198 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Bombardier | 25 | 25 | 0 | 0 | 116 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Cessna | 25 | 25 | 0 | 0 | 286 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Continental | 25 | 25 | 0 | 0 | 250 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Embraer | 25 | 25 | 0 | 0 | 117 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Enstrom | 25 | 25 | 0 | 0 | 56 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Grumman | 25 | 25 | 0 | 0 | 128 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Gulfstream | 25 | 25 | 0 | 0 | 144 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Hughes | 25 | 25 | 0 | 0 | 125 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Learjet | 25 | 25 | 0 | 0 | 118 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Luscombe | 25 | 25 | 0 | 0 | 57 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Lycoming | 25 | 25 | 0 | 0 | 289 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Maule | 25 | 25 | 0 | 0 | 95 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Mooney | 25 | 25 | 0 | 0 | 46 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Piper | 25 | 25 | 0 | 0 | 270 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Schweizer | 25 | 25 | 0 | 0 | 141 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Stinson | 25 | 25 | 0 | 0 | 11 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Taylorcraft | 25 | 25 | 0 | 0 | 135 | 0 | fuel: 25, cc: 25, hp: 25, nm: 25, trans: 25, drive: 25, z100: 25, ts: 25, fe: 25, wt: 25, len: 25, wid: 25, ht: 25, wb: 25 |
| Geo | 15 | 19 | 0 | 0 | 0 | 0 | hp: 19, nm: 19, trans: 19, drive: 19, z100: 19, ts: 19, fe: 19, wt: 19, len: 19, wid: 19, ht: 19, wb: 19 |
| De Tomaso | 4 | 18 | 0 | 0 | 0 | 0 | fuel: 18, hp: 18, nm: 18, trans: 18, drive: 18, z100: 18, ts: 18, fe: 18, wt: 18, len: 18, wid: 18, ht: 18, wb: 18 |
| Hawker | 18 | 18 | 0 | 0 | 85 | 0 | fuel: 18, cc: 18, hp: 18, nm: 18, trans: 18, drive: 18, z100: 18, ts: 18, fe: 18, wt: 18, len: 18, wid: 18, ht: 18, wb: 18 |
| JAC | 17 | 17 | 0 | 0 | 9 | 0 | fuel: 17, cc: 17, hp: 17, nm: 17, trans: 17, drive: 17, z100: 17, ts: 17, fe: 17, wt: 17, len: 17, wid: 17, ht: 17, wb: 17 |
| Talbot | 9 | 17 | 0 | 0 | 0 | 0 | fuel: 17, hp: 17, nm: 17, trans: 17, drive: 17, z100: 17, ts: 17, fe: 17, wt: 17, len: 17, wid: 17, ht: 17, wb: 17 |
| GAC | 14 | 14 | 0 | 0 | 12 | 0 | fuel: 14, cc: 14, hp: 14, nm: 14, trans: 14, drive: 14, z100: 14, ts: 14, fe: 14, wt: 14, len: 14, wid: 14, ht: 14, wb: 14 |
| Dongfeng | 13 | 13 | 0 | 0 | 5 | 0 | fuel: 13, cc: 13, hp: 13, nm: 13, trans: 13, drive: 13, z100: 13, ts: 13, fe: 13, wt: 13, len: 13, wid: 13, ht: 13, wb: 13 |
| Jetour | 12 | 12 | 0 | 0 | 3 | 0 | fuel: 12, cc: 12, hp: 12, nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12 |
| SWM | 10 | 12 | 0 | 0 | 0 | 0 | nm: 12, trans: 12, drive: 12, z100: 12, ts: 12, fe: 12, wt: 12, len: 12, wid: 12, ht: 12, wb: 12, fuel: 8, hp: 8 |
| Zeekr | 4 | 12 | 0 | 0 | 0 | 0 | cc: 12, nm: 12, fe: 12, wt: 1 |
| Dassault | 11 | 11 | 0 | 0 | 120 | 0 | fuel: 11, cc: 11, hp: 11, nm: 11, trans: 11, drive: 11, z100: 11, ts: 11, fe: 11, wt: 11, len: 11, wid: 11, ht: 11, wb: 11 |
| FAW | 4 | 10 | 0 | 0 | 0 | 0 | nm: 10, trans: 10, drive: 10, z100: 10, ts: 10, fe: 10, wt: 10, len: 10, wid: 10, ht: 10, wb: 10, cc: 7 |
| MD Helicopters | 10 | 10 | 0 | 0 | 71 | 0 | fuel: 10, cc: 10, hp: 10, nm: 10, trans: 10, drive: 10, z100: 10, ts: 10, fe: 10, wt: 10, len: 10, wid: 10, ht: 10, wb: 10 |
| Robinson Helicopter | 10 | 10 | 0 | 0 | 59 | 0 | fuel: 10, cc: 10, hp: 10, nm: 10, trans: 10, drive: 10, z100: 10, ts: 10, fe: 10, wt: 10, len: 10, wid: 10, ht: 10, wb: 10 |
| De Havilland | 9 | 9 | 0 | 0 | 20 | 0 | fuel: 9, cc: 9, hp: 9, nm: 9, trans: 9, drive: 9, z100: 9, ts: 9, fe: 9, wt: 9, len: 9, wid: 9, ht: 9, wb: 9 |
| Tank | 8 | 8 | 0 | 0 | 2 | 0 | fuel: 8, cc: 8, hp: 8, nm: 8, trans: 8, drive: 8, z100: 8, ts: 8, fe: 8, wt: 8, len: 8, wid: 8, ht: 8, wb: 8 |
| Tatra | 6 | 8 | 0 | 0 | 0 | 0 | fuel: 8, hp: 8, nm: 8, trans: 8, drive: 8, z100: 8, ts: 8, fe: 8, wt: 8, len: 8, wid: 8, ht: 8, wb: 8 |
| Aiways | 2 | 7 | 0 | 0 | 0 | 0 | cc: 7, nm: 7, trans: 7, drive: 7, z100: 7, ts: 7, fe: 7, wt: 7, len: 7, wid: 7, ht: 7, wb: 7 |
| Lynk & Co | 7 | 7 | 0 | 0 | 9 | 0 | fuel: 7, cc: 7, hp: 7, nm: 7, trans: 7, drive: 7, z100: 7, ts: 7, fe: 7, wt: 7, len: 7, wid: 7, ht: 7, wb: 7 |
| Ora | 7 | 7 | 0 | 0 | 2 | 0 | fuel: 7, cc: 7, hp: 7, nm: 7, trans: 7, drive: 7, z100: 7, ts: 7, fe: 7, wt: 7, len: 7, wid: 7, ht: 7, wb: 7 |
| Arcfox | 2 | 6 | 0 | 0 | 0 | 0 | cc: 6, nm: 6, ts: 6, fe: 6, wt: 6 |
| Bertone | 5 | 6 | 0 | 0 | 0 | 0 | nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6, fuel: 5, hp: 5 |
| e.GO | 3 | 6 | 0 | 0 | 0 | 0 | cc: 6, nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6, hp: 1 |
| RUF | 5 | 6 | 0 | 0 | 0 | 0 | nm: 6, trans: 6, drive: 6, z100: 6, ts: 6, fe: 6, wt: 6, len: 6, wid: 6, ht: 6, wb: 6 |
| Togg | 2 | 6 | 0 | 0 | 0 | 0 | cc: 6, nm: 6, fe: 6 |
| Seres | 3 | 5 | 0 | 0 | 0 | 0 | cc: 4, nm: 5, trans: 5, drive: 5, z100: 5, ts: 5, fe: 5, wt: 5, len: 5, wid: 5, ht: 5, wb: 5, fuel: 1, hp: 1 |
| Exeed | 4 | 4 | 0 | 0 | 2 | 0 | fuel: 4, cc: 4, hp: 4, nm: 4, trans: 4, drive: 4, z100: 4, ts: 4, fe: 4, wt: 4, len: 4, wid: 4, ht: 4, wb: 4 |
| DAF | 3 | 3 | 0 | 0 | 124 | 0 | fuel: 3, cc: 3, hp: 3, nm: 3, trans: 3, drive: 3, z100: 3, ts: 3, fe: 3, wt: 3, len: 3, wid: 3, ht: 3, wb: 3 |
| Iveco | 3 | 3 | 0 | 0 | 230 | 0 | fuel: 3, cc: 3, hp: 3, nm: 3, trans: 3, drive: 3, z100: 3, ts: 3, fe: 3, wt: 3, len: 3, wid: 3, ht: 3, wb: 3 |
| MAN | 3 | 3 | 0 | 0 | 126 | 0 | fuel: 3, cc: 3, hp: 3, nm: 3, trans: 3, drive: 3, z100: 3, ts: 3, fe: 3, wt: 3, len: 3, wid: 3, ht: 3, wb: 3 |
| Mercedes-Benz Trucks | 3 | 3 | 0 | 0 | 1679 | 0 | fuel: 3, cc: 3, hp: 3, nm: 3, trans: 3, drive: 3, z100: 3, ts: 3, fe: 3, wt: 3, len: 3, wid: 3, ht: 3, wb: 3 |
| Cirrus | 2 | 2 | 0 | 0 | 34 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| EMC | 1 | 2 | 0 | 0 | 0 | 0 | nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Renault Trucks | 2 | 2 | 0 | 0 | 73 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Scania | 2 | 2 | 0 | 0 | 82 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| Volvo Trucks | 2 | 2 | 0 | 0 | 113 | 0 | fuel: 2, cc: 2, hp: 2, nm: 2, trans: 2, drive: 2, z100: 2, ts: 2, fe: 2, wt: 2, len: 2, wid: 2, ht: 2, wb: 2 |
| BAIC | 1 | 1 | 0 | 0 | 0 | 0 | cc: 1, z100: 1, ts: 1, wt: 1 |
| Borgward | 1 | 1 | 0 | 0 | 0 | 0 | z100: 1, fe: 1 |
| Xiaomi | 1 | 1 | 0 | 0 | 0 | 0 | cc: 1, nm: 1, fe: 1 |
