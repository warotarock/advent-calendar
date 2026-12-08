import * as THREE from 'three';
import { CourseSpec } from '../game/types';
import { TrackSpline } from '../track/TrackSpline';
import { PixelTextureGenerator } from '../assets/PixelTextureGenerator';
import { PIXEL_ART_DATA } from '../assets/pixelArtData';
import { generateCityBuildings } from './CityLayout';

/**
 * Builds theme-specific retro-SF 3D environments (no single static backdrop image).
 * Supports 6 distinct visual worlds, all with track-cleared 3D landmark placements:
 * - skyline_day: Clear blue sky, white/light-gray cloud sea, 3 glass skyscraper facade types
 * - neon_helix: Purple neon night sky, dark cloud sea, lit night city towers
 * - solar_canyon: Sunset sky, red-brown canyon floor, stepped mesa rock pillars
 * - orbital_ring: Deep space starfield, low-poly planet below, orbital station rings
 * - tempest_jungle: Yellow-tinted storm sky, endless green-black jungle canopy, ancient monolithic ruins
 * - arctic_aurora: Polar aurora sky, bright white snow clouds, faceted cyan/white ice crystal pillars
 */
export class EnvironmentBuilder {
  public static build(
    course: CourseSpec,
    spline: TrackSpline,
    texGen: PixelTextureGenerator
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'environment';

    const theme = course.environmentTheme;
    const cx = spline.boundsCenter.x;
    const cz = spline.boundsCenter.z;
    const skyRadius = Math.max(2800, spline.boundsRadius * 2.4 + 1200);
    const groundSize = Math.max(5400, skyRadius * 2.1);

    // 1. Dedicated pixel-art sky dome per theme (neon_helix preserves original skyPattern)
    const skyData =
      theme === 'skyline_day'
        ? PIXEL_ART_DATA.daySkyPattern
        : theme === 'tempest_jungle'
          ? PIXEL_ART_DATA.stormSkyPattern
          : theme === 'solar_canyon'
            ? PIXEL_ART_DATA.sunsetSkyPattern
            : theme === 'orbital_ring'
              ? PIXEL_ART_DATA.spaceSkyPattern
              : theme === 'arctic_aurora'
                ? PIXEL_ART_DATA.auroraSkyPattern
                : PIXEL_ART_DATA.skyPattern;
    const skyTex = texGen.createTexture(skyData);
    const skyGeo = new THREE.SphereGeometry(skyRadius, 24, 16);
    const skyTint =
      theme === 'neon_helix'
        ? new THREE.Color(course.skyColor).lerp(new THREE.Color('#ffffff'), 0.35)
        : new THREE.Color('#ffffff');
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      color: skyTint,
      side: THREE.BackSide,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.position.set(cx, 0, cz);
    group.add(skyDome);

    // Sunset disc accent on SOLAR CANYON horizon
    if (theme === 'solar_canyon') {
      const sunGeo = new THREE.CircleGeometry(skyRadius * 0.14, 16);
      const sunMat = new THREE.MeshBasicMaterial({
        color: 0xffd266,
        fog: false,
      });
      const sun = new THREE.Mesh(sunGeo, sunMat);
      sun.position.set(cx + skyRadius * 0.35, skyRadius * 0.12, cz - skyRadius * 0.85);
      sun.lookAt(cx, 0, cz);
      group.add(sun);
    }

    // 2. Ground / Cloud Sea / Planet layer per theme
    if (theme === 'orbital_ring') {
      // Deep space: low-poly planet below + giant orbital station rings scaled to course
      const planetTex = texGen.createTexture(PIXEL_ART_DATA.planetSurface);
      const planetR = Math.max(720, spline.boundsRadius * 0.65);
      const planetGeo = new THREE.SphereGeometry(planetR, 22, 16);
      const planetMat = new THREE.MeshLambertMaterial({ map: planetTex });
      const planet = new THREE.Mesh(planetGeo, planetMat);
      planet.position.set(cx + 140, -planetR - 240, cz - 180);
      group.add(planet);

      const ringR1 = Math.max(1150, spline.boundsRadius * 1.18);
      const ringGeo1 = new THREE.TorusGeometry(ringR1, 10, 6, 40);
      const ringMat1 = new THREE.MeshBasicMaterial({
        color: 0x29e3ff,
        transparent: true,
        opacity: 0.32,
      });
      const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
      ring1.rotation.x = Math.PI * 0.44;
      ring1.position.set(cx, 160, cz);
      group.add(ring1);

      const ringR2 = Math.max(1450, spline.boundsRadius * 1.45);
      const ringGeo2 = new THREE.TorusGeometry(ringR2, 7, 6, 44);
      const ringMat2 = new THREE.MeshBasicMaterial({
        color: 0xffe44d,
        transparent: true,
        opacity: 0.22,
      });
      const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
      ring2.rotation.x = Math.PI * 0.56;
      ring2.rotation.y = 0.4;
      ring2.position.set(cx, -140, cz);
      group.add(ring2);
    } else {
      const groundTexData =
        theme === 'skyline_day' || theme === 'arctic_aurora'
          ? PIXEL_ART_DATA.cloudSeaWhite
          : theme === 'tempest_jungle'
            ? PIXEL_ART_DATA.jungleCanopy
            : PIXEL_ART_DATA.cloudSea;
      const groundTex = texGen.createTexture(groundTexData);
      const planeGeo = new THREE.PlaneGeometry(groundSize, groundSize, 1, 1);

      const planeMat1 = new THREE.MeshBasicMaterial({
        map: groundTex,
        color:
          theme === 'skyline_day' || theme === 'tempest_jungle'
            ? new THREE.Color('#ffffff')
            : new THREE.Color(course.cloudColor),
      });
      const plane1 = new THREE.Mesh(planeGeo, planeMat1);
      plane1.rotation.x = -Math.PI / 2;
      plane1.position.set(cx, -210, cz);
      group.add(plane1);

      if (theme !== 'tempest_jungle' && theme !== 'solar_canyon') {
        const planeMat2 = new THREE.MeshBasicMaterial({
          map: groundTex,
          color:
            theme === 'skyline_day'
              ? new THREE.Color('#dce6f0')
              : new THREE.Color(course.cloudColor).multiplyScalar(0.72),
          transparent: true,
          opacity: 0.65,
        });
        const plane2 = new THREE.Mesh(planeGeo, planeMat2);
        plane2.rotation.x = -Math.PI / 2;
        plane2.position.set(cx + 180, -170, cz - 140);
        group.add(plane2);
      }
    }

    // 3. Track-cleared 3D landmarks / buildings per theme
    const placements = generateCityBuildings(course, spline, theme === 'orbital_ring' ? 90 : 240);
    const dummy = new THREE.Object3D();

    if (theme === 'skyline_day') {
      // 3 distinct glass-window skyscraper facade types
      const textures = [
        texGen.createTexture(PIXEL_ART_DATA.glassTower1),
        texGen.createTexture(PIXEL_ART_DATA.glassTower2),
        texGen.createTexture(PIXEL_ART_DATA.glassTower3),
      ];
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const buckets = [[], [], []] as Array<typeof placements>;
      for (let i = 0; i < placements.length; i++) {
        buckets[i % 3].push(placements[i]);
      }
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        const list = buckets[bIdx];
        if (list.length === 0) continue;
        const mat = new THREE.MeshLambertMaterial({ map: textures[bIdx] });
        const inst = new THREE.InstancedMesh(boxGeo, mat, list.length);
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          dummy.position.set(b.x, b.yCenter, b.z);
          dummy.scale.set(b.width, b.height, b.depth);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      }
    } else if (theme === 'tempest_jungle') {
      // Massive ancient monolithic ruins & stepped pyramids rising out of the jungle
      const ruinTex = texGen.createTexture(PIXEL_ART_DATA.ancientRuin);
      const ruinMat = new THREE.MeshLambertMaterial({ map: ruinTex });

      const monolithList = placements.filter((_, i) => i % 2 === 0);
      const pyramidList = placements.filter((_, i) => i % 2 === 1);

      const monolithGeo = new THREE.BoxGeometry(1, 1, 1);
      const monolithInst = new THREE.InstancedMesh(monolithGeo, ruinMat, monolithList.length);
      for (let i = 0; i < monolithList.length; i++) {
        const b = monolithList[i];
        dummy.position.set(b.x, b.yCenter, b.z);
        dummy.scale.set(b.width * 1.1, b.height * 0.95, b.depth * 1.1);
        dummy.rotation.set(0, b.rotationY, 0);
        dummy.updateMatrix();
        monolithInst.setMatrixAt(i, dummy.matrix);
      }
      monolithInst.instanceMatrix.needsUpdate = true;
      group.add(monolithInst);

      const pyramidGeo = new THREE.CylinderGeometry(0.28, 0.95, 1, 4);
      const pyramidInst = new THREE.InstancedMesh(pyramidGeo, ruinMat, pyramidList.length);
      for (let i = 0; i < pyramidList.length; i++) {
        const b = pyramidList[i];
        dummy.position.set(b.x, b.yCenter, b.z);
        dummy.scale.set(b.width * 1.35, b.height * 0.85, b.depth * 1.35);
        dummy.rotation.set(0, b.rotationY + Math.PI / 4, 0);
        dummy.updateMatrix();
        pyramidInst.setMatrixAt(i, dummy.matrix);
      }
      pyramidInst.instanceMatrix.needsUpdate = true;
      group.add(pyramidInst);
    } else if (theme === 'solar_canyon') {
      // Red-brown canyon mesa pillars
      const mesaTex = texGen.createTexture(PIXEL_ART_DATA.canyonMesa);
      const mesaGeo = new THREE.CylinderGeometry(0.68, 1.0, 1, 6);
      const mesaMat = new THREE.MeshLambertMaterial({ map: mesaTex });
      const inst = new THREE.InstancedMesh(mesaGeo, mesaMat, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const b = placements[i];
        dummy.position.set(b.x, b.yCenter, b.z);
        dummy.scale.set(b.width * 1.25, b.height, b.depth * 1.25);
        dummy.rotation.set(0, b.rotationY, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    } else if (theme === 'arctic_aurora') {
      // Faceted cyan/white ice crystal pillars
      const iceTex = texGen.createTexture(PIXEL_ART_DATA.iceCrystal);
      const iceGeo = new THREE.CylinderGeometry(0.15, 0.85, 1, 6);
      const iceMat = new THREE.MeshLambertMaterial({ map: iceTex });
      const inst = new THREE.InstancedMesh(iceGeo, iceMat, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const b = placements[i];
        dummy.position.set(b.x, b.yCenter, b.z);
        dummy.scale.set(b.width * 0.9, b.height * 1.05, b.depth * 0.9);
        dummy.rotation.set(0, b.rotationY, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    } else if (theme === 'orbital_ring') {
      // Floating orbital station pylons
      const pylonTex = texGen.createTexture(PIXEL_ART_DATA.cityBuilding);
      const pylonGeo = new THREE.OctahedronGeometry(0.65, 0);
      const pylonMat = new THREE.MeshLambertMaterial({
        map: pylonTex,
        color: new THREE.Color('#66d9ff'),
      });
      const inst = new THREE.InstancedMesh(pylonGeo, pylonMat, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const b = placements[i];
        dummy.position.set(b.x, b.yCenter + 90, b.z);
        dummy.scale.set(b.width * 0.7, b.height * 0.45, b.depth * 0.7);
        dummy.rotation.set(0, b.rotationY, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    } else {
      // neon_helix: Night futuristic city towers + distant orbital ring
      const buildingTex = texGen.createTexture(PIXEL_ART_DATA.cityBuilding);
      const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
      const buildingMat = new THREE.MeshLambertMaterial({
        map: buildingTex,
        color: new THREE.Color(course.cityColor),
      });
      const buildings = new THREE.InstancedMesh(buildingGeo, buildingMat, placements.length);
      for (let i = 0; i < placements.length; i++) {
        const b = placements[i];
        dummy.position.set(b.x, b.yCenter, b.z);
        dummy.scale.set(b.width, b.height, b.depth);
        dummy.rotation.set(0, b.rotationY, 0);
        dummy.updateMatrix();
        buildings.setMatrixAt(i, dummy.matrix);
      }
      buildings.instanceMatrix.needsUpdate = true;
      group.add(buildings);

      const ringGeo = new THREE.TorusGeometry(680, 4, 6, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x29e3ff,
        transparent: true,
        opacity: 0.25,
      });
      const orbitalRing = new THREE.Mesh(ringGeo, ringMat);
      orbitalRing.rotation.x = Math.PI * 0.42;
      orbitalRing.position.set(0, 180, 0);
      group.add(orbitalRing);
    }

    return group;
  }
}
