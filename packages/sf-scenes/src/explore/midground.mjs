/**
 * The ground between the streamed tiles and the horizon, inside the sea world's square.
 *
 * City drive's horizon shell has a point every 180 m, which is enough for Marin from across
 * the bay but turns Alcatraz into a flat smear two kilometres out. This mesh is the sea
 * world's own terrain, a point every 40 m, so islands, hills and the sea bed keep their
 * shape. It wears the horizon ground material: it gives way wherever a streamed tile has
 * loaded, and the horizon shell gives way to it inside the square.
 */
import * as THREE from 'three';

export function buildMidground({ sea, material, n = 400 }) {
  const { centre: [cx, cz], side, heightAt } = sea, step = side / (n - 1), x0 = cx - side / 2, z0 = cz - side / 2;
  const positions = new Float32Array(n * n * 3), index = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 3, x = x0 + i * step, z = z0 + j * step;
    positions[k] = x;
    positions[k + 1] = heightAt(x, z);
    positions[k + 2] = z;
  }
  let o = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    index[o++] = a; index[o++] = c; index[o++] = b;
    index[o++] = b; index[o++] = c; index[o++] = d;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'explore-midground';
  // It takes shadows but casts none, which would cost a second pass of 300,000 triangles for shadows nobody sees.
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.ownShadows = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/**
 * Which 320 m squares of the streamed city have loaded, as a texture over the sea world's square, in the form the horizon
 * ground material reads (`localCoverage`, `localBounds`, `localGrid`).
 */
export function createTileCoverage(sea, size = 320) {
  const { centre: [cx, cz], side } = sea, col0 = Math.floor((cx - side / 2) / size), row0 = Math.floor((cz - side / 2) / size);
  const width = Math.ceil((cx + side / 2) / size) - col0, height = Math.ceil((cz + side / 2) / size) - row0;
  const texture = new THREE.DataTexture(new Uint8Array(width * height), width, height, THREE.RedFormat);
  texture.needsUpdate = true;
  return {
    uniforms: {
      localCoverage: { value: texture },
      localBounds: { value: new THREE.Vector4(col0 * size, row0 * size, (col0 + width) * size, (row0 + height) * size) },
      localGrid: { value: new THREE.Vector4(col0, row0, width, height) },
    },
    set(key, present) {
      const [col, row] = key.split('/').map(Number), i = col - col0, j = row - row0;
      if (i < 0 || j < 0 || i >= width || j >= height) return;
      texture.image.data[j * width + i] = present ? 255 : 0;
      texture.needsUpdate = true;
    },
  };
}
