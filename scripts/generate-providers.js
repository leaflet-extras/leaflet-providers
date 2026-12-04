const fs = require('fs');
const path = require('path');
const loadLeafletProviders = require('./load-leaflet-providers');

const filename = path.join(__dirname, '..', 'providers.json');
const providers = loadLeafletProviders().TileLayer.Provider.providers;
const json = JSON.stringify(providers, null, 2) + '\n';

if (process.argv[2] === '--check') {
	if (!fs.existsSync(filename) || fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n') !== json) {
		console.error('providers.json is out of date. Run npm run generate-providers.');
		process.exitCode = 1;
	}
} else {
	fs.writeFileSync(filename, json);
}
