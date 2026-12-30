import {writeFileSync} from 'node:fs';
import {catalog} from './catalog';

// Public reference only. Served as plain data from the same deployment as the UI.
writeFileSync('dist/platform-guide.txt',JSON.stringify(catalog())+'\n');
