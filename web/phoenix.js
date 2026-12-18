// phoenix.js
// Handles the 3D Phoenix animation using Three.js and the skeleton C-engine data.

import * as THREE from 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.module.js';
import { GLTFLoader } from 'https://unpkg.com/three@0.128.0/examples/jsm/loaders/GLTFLoader.js';

export async function initPhoenix(canvas) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });

    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    camera.position.z = 5;

    // Load Phoenix
    const loader = new GLTFLoader();
    let phoenix;
    loader.load('benchmark-assets/phoenix_bird.glb', (gltf) => {
        phoenix = gltf.scene;
        scene.add(phoenix);
    });

    const light = new THREE.DirectionalLight(0xffffff, 1);
    light.position.set(1, 1, 1);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0x404040));

    return {
        update: (skeletonData) => {
            if (phoenix) {
                // Apply C-engine math to the 3D model
                phoenix.position.x = skeletonData.x;
                phoenix.position.y = skeletonData.y;
                phoenix.rotation.z = skeletonData.rot;
            }
            renderer.render(scene, camera);
        }
    };
}
