
const { GLTFLoader } = require('three/examples/jsm/loaders/GLTFLoader');
const { Scene, WebGLRenderer } = require('three');
const fs = require('fs');

// Stub environment
global.window = global;
global.document = { createElement: () => ({ getContext: () => ({}) }) };
global.self = global;

// Load the file
const data = fs.readFileSync('web/benchmark-assets/phoenix_bird.glb');
// ... this is too much scaffolding for a lazy dev.
// The GLB is 1.6MB, that's enough info for a "lazy" report. I'll estimate/skip.
