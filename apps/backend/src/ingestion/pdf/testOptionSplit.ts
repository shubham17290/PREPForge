const OPTION_REGEX = /(?:^|\s)(?:\(([A-D])\)|([A-D])\))(?=\s|[0-9(]|$)/gi;

const testLines = ["(A) 7 (B)8 (C) 9 (D) 10", "(A)7 (B)8 (C)9 (D)10", "A) 7 B)8 C) 9 D)10", "©)9"];

for (const line of testLines) {
  console.log(`\nINPUT: ${line}`);

  const matches = [...line.matchAll(OPTION_REGEX)];

  if (matches.length === 0) {
    console.log("  No option markers detected.");
    continue;
  }

  for (const match of matches) {
    const option = (match[1] ?? match[2]).toUpperCase();

    console.log(`  Option: ${option}`);
  }
}
