import * as THREE from 'three';
import type { WeatherMode } from '../../sim/types';
import type { ProceduralTextureBundle } from '../proceduralTextures';

export const BASIN_OUTER_RIM_RADIUS = 1.92;
export const BASIN_INNER_RIM_RADIUS = 1.76;
export const BASIN_RIM_Y = 1.04;
export const WATER_Y = 0.86;
export const POOL_RADIUS = 1.66;

export interface BasinEnvironmentResult {
  basinGroup: THREE.Group;
  environmentGroup: THREE.Group;
  setWeatherAtmosphere: (weather: WeatherMode) => void;
  dispose: () => void;
}

/**
 * Add subtle warm ceramic Fresnel silhouette rim light & stoneware glaze sheen
 * so the dark charcoal basin reads with sculptural 3D volume even in ?mode=desktop.
 */
function applyCeramicRimShader(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'ceramic-stoneware-rim-v1';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      /* glsl */ `
      varying vec3 vCerWorldPos;
      varying vec3 vCerWorldNormal;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vCerWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vCerWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      varying vec3 vCerWorldPos;
      varying vec3 vCerWorldNormal;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      vec3 cV = normalize(cameraPosition - vCerWorldPos);
      vec3 cN = normalize(vCerWorldNormal);
      // Warm grazing rim light strictly hugging the outer stoneware curvature (never washes inner pool wall)
      float outerMask = smoothstep(1.66, 1.84, length(vCerWorldPos.xz));
      float rim = pow(1.0 - clamp(dot(cN, cV), 0.0, 1.0), 3.1) * outerMask;
      float upperWarmth = smoothstep(0.12, 0.98, vCerWorldPos.y);
      float sideBias = smoothstep(-0.35, 0.95, abs(cN.x) * 0.85 + max(0.0, cN.y) * 0.65);
      // Subtle matte-glazed stoneware warm micro-sheen from overhead lamp
      vec3 rimGold = vec3(0.55, 0.36, 0.19);
      totalEmissiveRadiance += rimGold * rim * (0.28 + 0.55 * upperWarmth) * (0.45 + 0.55 * sideBias) * 0.42;
      `,
    );
  };
}

export function buildBasinAndStand(textures: ProceduralTextureBundle): BasinEnvironmentResult {
  const basinGroup = new THREE.Group();
  basinGroup.name = 'BasinAndStand';

  const environmentGroup = new THREE.Group();
  environmentGroup.name = 'WindowSillEnvironment';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Carved Honey-Oak Circular Wooden Stand (LatheGeometry, bottom flush at y = 0)
  const standProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(1.42, 0.0),
    new THREE.Vector2(1.52, 0.025),
    new THREE.Vector2(1.58, 0.085),
    new THREE.Vector2(1.61, 0.145),
    new THREE.Vector2(1.59, 0.195),
    new THREE.Vector2(1.52, 0.22),
    new THREE.Vector2(1.44, 0.215),
    new THREE.Vector2(1.37, 0.155),
    new THREE.Vector2(1.26, 0.095),
    new THREE.Vector2(0.0, 0.085),
  ];
  const standGeo = new THREE.LatheGeometry(standProfile, 72);
  standGeo.computeVertexNormals();
  geometries.push(standGeo);

  const standMat = new THREE.MeshStandardMaterial({
    color: 0xdcb892,
    map: textures.woodStandMap,
    bumpMap: textures.woodStandBump,
    bumpScale: 0.022,
    roughnessMap: textures.woodStandRoughness,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.85,
  });
  materials.push(standMat);

  const standMesh = new THREE.Mesh(standGeo, standMat);
  standMesh.name = 'WoodenSaucerStand';
  standMesh.castShadow = true;
  standMesh.receiveShadow = true;
  basinGroup.add(standMesh);

  // Subtle darker wood groove ring around the saucer outer bevel
  const standTrimGeo = new THREE.TorusGeometry(1.57, 0.012, 10, 72);
  standTrimGeo.rotateX(Math.PI / 2);
  geometries.push(standTrimGeo);
  const standTrimMat = new THREE.MeshStandardMaterial({
    color: 0x4f2f16,
    roughness: 0.68,
    metalness: 0.02,
  });
  materials.push(standTrimMat);
  const standTrim = new THREE.Mesh(standTrimGeo, standTrimMat);
  standTrim.position.y = 0.11;
  basinGroup.add(standTrim);

  // 2. Matte-Glazed Dark Charcoal Coarse Stoneware Ceramic Basin (with Normal Map + Warm Rim)
  const ceramicProfile = [
    new THREE.Vector2(0.0, 0.095),
    new THREE.Vector2(1.16, 0.095),
    new THREE.Vector2(1.26, 0.125),
    new THREE.Vector2(1.42, 0.21),
    new THREE.Vector2(1.62, 0.36),
    new THREE.Vector2(1.78, 0.56),
    new THREE.Vector2(1.88, 0.78),
    new THREE.Vector2(1.92, 0.96),
    new THREE.Vector2(1.91, 1.03),
    new THREE.Vector2(1.85, 1.055),
    new THREE.Vector2(1.78, 1.035),
    new THREE.Vector2(1.75, 0.94),
    new THREE.Vector2(1.69, 0.66),
    new THREE.Vector2(1.52, 0.34),
    new THREE.Vector2(1.24, 0.16),
    new THREE.Vector2(0.0, 0.11),
  ];
  const ceramicGeo = new THREE.LatheGeometry(ceramicProfile, 84);
  ceramicGeo.computeVertexNormals();
  ceramicGeo.computeTangents();
  geometries.push(ceramicGeo);

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.ceramicMap,
    normalMap: textures.ceramicNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.ceramicRoughness,
    roughness: 0.94,
    metalness: 0.08,
    envMapIntensity: 0.92,
  });
  applyCeramicRimShader(ceramicMat);
  materials.push(ceramicMat);

  const ceramicMesh = new THREE.Mesh(ceramicGeo, ceramicMat);
  ceramicMesh.name = 'CharcoalCeramicBasin';
  ceramicMesh.castShadow = true;
  ceramicMesh.receiveShadow = true;
  basinGroup.add(ceramicMesh);

  // Inner wet mossy ceramic liner covering up to the inner rim below Hydrocotyle overhang
  const linerGeo = new THREE.CylinderGeometry(1.72, 1.32, 0.72, 64, 1, true);
  geometries.push(linerGeo);
  const linerMat = new THREE.MeshStandardMaterial({
    color: 0x05150d,
    roughness: 0.42,
    metalness: 0.05,
    side: THREE.BackSide,
  });
  materials.push(linerMat);
  const linerMesh = new THREE.Mesh(linerGeo, linerMat);
  linerMesh.position.y = 0.64;
  basinGroup.add(linerMesh);

  // Contact Shadow 1: Tight deep shadow where the heavy charcoal stoneware presses into the wooden saucer
  const basinSeatShadowGeo = new THREE.PlaneGeometry(3.02, 3.02);
  basinSeatShadowGeo.rotateX(-Math.PI / 2);
  geometries.push(basinSeatShadowGeo);
  const basinSeatShadowMat = new THREE.MeshBasicMaterial({
    map: textures.basinStandShadowMap,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  materials.push(basinSeatShadowMat);
  const basinSeatShadow = new THREE.Mesh(basinSeatShadowGeo, basinSeatShadowMat);
  basinSeatShadow.name = 'BasinToStandContactShadow';
  basinSeatShadow.position.y = 0.145;
  basinSeatShadow.renderOrder = 2;
  basinGroup.add(basinSeatShadow);

  // Contact Shadow 2: Rich multi-falloff contact shadow grounding the wooden saucer solidly on the tabletop
  const contactGeo = new THREE.PlaneGeometry(4.45, 4.45);
  contactGeo.rotateX(-Math.PI / 2);
  geometries.push(contactGeo);
  const contactMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  materials.push(contactMat);
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.name = 'StandToTableContactShadow';
  contactShadow.position.y = 0.008;
  contactShadow.renderOrder = 1;
  basinGroup.add(contactShadow);

  // 3. Warm Weathered Wooden Tabletop / Windowsill with pore roughness & fiber bump
  const tableGeo = new THREE.BoxGeometry(11.5, 0.36, 5.8);
  geometries.push(tableGeo);
  const tableMat = new THREE.MeshStandardMaterial({
    color: 0xdcc3a6,
    map: textures.woodTableMap,
    bumpMap: textures.woodTableBump,
    bumpScale: 0.032,
    roughnessMap: textures.woodTableRoughness,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.78,
  });
  materials.push(tableMat);

  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.name = 'WarmWoodenTable';
  tableMesh.position.set(0, -0.18, 0.45);
  tableMesh.receiveShadow = true;
  environmentGroup.add(tableMesh);

  // Curved soft out-of-focus sunlit warm indoor room backdrop behind the sill
  const backdropGeo = new THREE.CylinderGeometry(
    11.0,
    11.0,
    11.5,
    48,
    1,
    true,
    Math.PI * 0.6,
    Math.PI * 0.8,
  );
  geometries.push(backdropGeo);
  const backdropMat = new THREE.MeshBasicMaterial({
    map: textures.roomBackdropMap,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  materials.push(backdropMat);

  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
  backdropMesh.name = 'SunlitRoomBackdrop';
  backdropMesh.position.set(0, 2.2, 0.5);
  environmentGroup.add(backdropMesh);

  const setWeatherAtmosphere = (weather: WeatherMode) => {
    if (weather === 'night') {
      backdropMat.color.set('#1a2232');
      tableMat.color.set('#6e5c4a');
    } else if (weather === 'rain') {
      backdropMat.color.set('#687886');
      tableMat.color.set('#a89b8e');
    } else {
      backdropMat.color.set('#ffffff');
      tableMat.color.set('#dcc3a6');
    }
  };

  return {
    basinGroup,
    environmentGroup,
    setWeatherAtmosphere,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
