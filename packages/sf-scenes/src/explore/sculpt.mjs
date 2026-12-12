/**
 * The material the model kit's landmarks wear (`kit.mjs`): the Palace of Fine Arts, the
 * windmills, Alcatraz's lighthouse and water tower, and the Bay Bridge. Colour, roughness,
 * metalness and glow are carried per vertex, so a whole landmark is one mesh and one draw
 * call, and a soft rim of sky light lifts it off whatever stands behind it.
 */
import * as THREE from 'three';

export function createSculptMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 matl;\nvarying vec3 vMatl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatl = matl;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMatl;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMatl.x, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMatl.y;')
      // A lamp on the bridge or the lighthouse's lantern glows by its own light.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vMatl.z * 2.6;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rimLight = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * (0.4 + 0.6 * saturate(normal.y * 0.5 + 0.5));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.72, 0.86, 1.0) * rimLight * 0.32 * (1.0 - metalnessFactor);`);
  };
  material.customProgramCacheKey = () => 'explore-sculpt';
  return material;
}
