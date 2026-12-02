// Requests one tile from every provider layer, without a browser, and exits
// non-zero when a tile does not load. Layers that need an API key or a
// registered domain are skipped.
// The browser test suite (tests/run.js) stays available as `npm run testsuite`.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TIMEOUT_MS = 20000;
const CONCURRENCY = 8;

// Just enough of Leaflet for leaflet-providers.js to resolve a layer's URL
// and options with its own initialize().
const L = {
	Util: { extend: Object.assign },
	TileLayer: {
		prototype: {
			initialize: function(url, options) {
				this.url = url;
				this.options = options;
			}
		},
		extend: function(proto) {
			const Layer = function() {
				proto.initialize.apply(this, arguments);
			};
			Layer.prototype = proto;
			return Layer;
		}
	},
	tileLayer: {}
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'leaflet-providers.js'), 'utf8'), { L: L });

const providers = L.TileLayer.Provider.providers;
const layerNames = [];
for (const provider in providers) {
	if (providers[provider].variants) {
		for (const variant in providers[provider].variants) {
			layerNames.push(provider + '.' + variant);
		}
	} else {
		layerNames.push(provider);
	}
}

function tileAt(lat, lng, z) {
	const n = Math.pow(2, z);
	const latRad = lat * Math.PI / 180;
	return {
		x: Math.floor((lng + 180) / 360 * n),
		y: Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n)
	};
}

// The tile that holds the layer's whole bounds at the deepest zoom where they
// still fit in one tile, and at least minZoom. Regional providers such as
// BasemapAT serve nothing at zoom 0.
function tileUrl(layer) {
	const options = layer.options;
	const bounds = options.bounds || [[0, 0], [0, 0]];
	let z = options.minZoom || 0;
	if (options.bounds) {
		while (z < (options.maxZoom || 18)) {
			const sw = tileAt(bounds[0][0], bounds[0][1], z + 1);
			const ne = tileAt(bounds[1][0], bounds[1][1], z + 1);
			if (sw.x !== ne.x || sw.y !== ne.y) {
				break;
			}
			z++;
		}
	}
	const tile = tileAt((bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2, z);
	if (options.tms) {
		tile.y = Math.pow(2, z) - 1 - tile.y;
	}
	tile.z = z;
	tile.r = '';
	tile.s = (options.subdomains || 'abc')[0];

	// Same substitution as L.Util.template.
	const data = Object.assign({}, options, tile);
	return layer.url.replace(/\{ *([\w_ -]+) *\}/g, function(match, key) {
		if (data[key] === undefined) {
			throw new Error('No value provided for variable ' + match);
		}
		return data[key];
	});
}

// Resolves to 'loaded', 'skipped', or a failure message.
async function check(name) {
	let url = '';
	try {
		url = tileUrl(new L.TileLayer.Provider(name));
		if (url.includes('<insert')) {
			return 'skipped';
		}
		const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
		await response.arrayBuffer();
		// Some providers (Stadia) only serve keyless requests from localhost
		// or a registered domain.
		if (response.status === 401 || response.status === 403) {
			return 'skipped';
		}
		if (response.ok) {
			return 'loaded';
		}
		return 'HTTP ' + response.status + ' ' + url;
	} catch (err) {
		return err.message + ' ' + url;
	}
}

async function main() {
	const counts = {
		loaded: 0,
		skipped: 0,
		failed: 0
	};
	let next = 0;
	async function worker() {
		while (next < layerNames.length) {
			const name = layerNames[next++];
			const result = await check(name);
			if (result in counts) {
				counts[result]++;
			} else {
				counts.failed++;
				console.error('FAIL ' + name + ': ' + result);
			}
		}
	}
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));

	console.log(counts.loaded + ' loaded, ' + counts.failed + ' failed, ' + counts.skipped + ' skipped (need an API key or a registered domain)');
	process.exit(Number(counts.failed > 0));
}

main();
