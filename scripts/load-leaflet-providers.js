const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = function loadLeafletProviders() {
	// Just enough of Leaflet to read the catalog and resolve layer options.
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
	const filename = path.join(__dirname, '..', 'leaflet-providers.js');
	vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { L }, { filename });
	return L;
};
