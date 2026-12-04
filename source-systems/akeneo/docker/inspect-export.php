<?php
// Reads one export for the smoke check.
//   inspect-export.php <file> summary        -> "rows=N" or "missing=<columns>"
//   inspect-export.php <file> name <sku>     -> the product's name, or ABSENT
//   inspect-export.php <file> pick <n>       -> the sku of the n-th product (from 1)
//                                               that has a name of its own and no parent

const EXPECTED = ['uuid', 'sku', 'categories', 'enabled', 'family', 'parent', 'groups',
	'name', 'description-en_US-ecommerce', 'price-EUR'];

[, $file, $mode] = $argv;
$handle = fopen($file, 'r');
$header = fgetcsv($handle, null, ',', '"', '');
$rows = [];
while (($row = fgetcsv($handle, null, ',', '"', '')) !== false) {
	$rows[] = array_combine($header, $row);
}

switch ($mode) {
	case 'summary':
		$missing = array_diff(EXPECTED, $header);
		echo $missing ? 'missing=' . implode(',', $missing) : 'rows=' . count($rows), "\n";
		break;
	case 'name':
		foreach ($rows as $row) {
			if ($row['sku'] === $argv[3]) {
				echo $row['name'], "\n";
				exit(0);
			}
		}
		echo "ABSENT\n";
		break;
	case 'pick':
		$seen = 0;
		foreach ($rows as $row) {
			if ($row['parent'] === '' && $row['name'] !== '' && ++$seen === (int) $argv[3]) {
				echo $row['sku'], "\n";
				exit(0);
			}
		}
		exit(1);
}
