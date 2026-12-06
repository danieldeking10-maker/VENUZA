import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Environment,
  Float,
  Lightformer,
  MeshReflectorMaterial,
  Sparkles,
} from '@react-three/drei';
import {
  createCarpetTextures,
  createCitySkylineTexture,
  createCurtainWallTexture,
  createMarbleTextures,
  createMarqueeSignTexture,
  createPlazaStoneTextures,
  createRadialGlowTexture,
} from './EntranceTextures';

export interface SceneControlState {
  pointerX: number;
  pointerY: number;
  scrollNorm: number;
  doorsOpenFactor: number;
  modalPush: number;
  reducedMotion: boolean;
}

const _lookTarget = new THREE.Vector3(0, 2.2, -3.5);

function StanchionRopePair({ zPos }: { zPos: number }) {
  const ropeGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.85, 0.92, zPos),
      new THREE.Vector3(-1.85, 0.72, zPos + 1.0),
      new THREE.Vector3(-1.85, 0.92, zPos + 2.0),
    ]);
    return new THREE.TubeGeometry(curve, 18, 0.025, 8, false);
  }, [zPos]);

  useEffect(() => () => ropeGeo.dispose(), [ropeGeo]);

  return (
    <group>
      {[-1.85, 1.85].map((x) => (
        <group key={x} position={[x, 0, zPos]}>
          <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.17, 0.2, 0.05, 22]} />
            <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.51, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.032, 0.88, 16]} />
            <meshStandardMaterial color="#f5c04a" metalness={0.92} roughness={0.18} />
          </mesh>
          <mesh position={[0, 0.98, 0]} castShadow>
            <sphereGeometry args={[0.05, 16, 16]} />
            <meshStandardMaterial color="#ffd97d" metalness={0.94} roughness={0.15} />
          </mesh>
        </group>
      ))}
      <mesh geometry={ropeGeo} castShadow>
        <meshPhysicalMaterial
          color="#7f1d3a"
          roughness={0.68}
          metalness={0.12}
          sheen={0.85}
          sheenColor="#f5c04a"
        />
      </mesh>
      <mesh geometry={ropeGeo} position={[3.7, 0, 0]} castShadow>
        <meshPhysicalMaterial
          color="#7f1d3a"
          roughness={0.68}
          metalness={0.12}
          sheen={0.85}
          sheenColor="#f5c04a"
        />
      </mesh>
    </group>
  );
}

function OrnamentalPlanterTree({
  position,
  seedOffset,
  reducedMotion,
}: {
  position: [number, number, number];
  seedOffset: number;
  reducedMotion: boolean;
}) {
  const canopyRef = useRef<THREE.Group | null>(null);

  useFrame((state) => {
    if (reducedMotion || !canopyRef.current) return;
    const t = state.clock.elapsedTime;
    canopyRef.current.rotation.z = Math.sin(t * 0.8 + seedOffset) * 0.024;
    canopyRef.current.rotation.x = Math.cos(t * 0.6 + seedOffset) * 0.018;
  });

  return (
    <group position={position}>
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.68, 1.45]} />
        <meshStandardMaterial color="#14183b" roughness={0.48} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.69, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.52, 0.055, 1.52]} />
        <meshStandardMaterial color="#f5c04a" metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0.675, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.32, 1.32]} />
        <meshStandardMaterial color="#1b1412" roughness={0.95} />
      </mesh>

      <group position={[0, 0.68, 0]}>
        <mesh position={[0, 0.9, 0]} rotation={[0.04, 0, -0.05]} castShadow>
          <cylinderGeometry args={[0.075, 0.12, 1.85, 10]} />
          <meshStandardMaterial color="#423127" roughness={0.9} />
        </mesh>
        <mesh position={[-0.14, 1.25, 0.08]} rotation={[0.25, 0.2, 0.4]} castShadow>
          <cylinderGeometry args={[0.04, 0.065, 1.1, 8]} />
          <meshStandardMaterial color="#423127" roughness={0.9} />
        </mesh>
        <mesh position={[0.16, 1.35, -0.06]} rotation={[-0.22, -0.1, -0.36]} castShadow>
          <cylinderGeometry args={[0.038, 0.062, 1.05, 8]} />
          <meshStandardMaterial color="#423127" roughness={0.9} />
        </mesh>

        <group ref={canopyRef} position={[0, 2.05, 0]}>
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <icosahedronGeometry args={[0.78, 2]} />
            <meshStandardMaterial color="#1f493d" roughness={0.82} />
          </mesh>
          <mesh position={[-0.45, -0.05, 0.22]} castShadow receiveShadow>
            <icosahedronGeometry args={[0.56, 2]} />
            <meshStandardMaterial color="#275a4b" roughness={0.82} />
          </mesh>
          <mesh position={[0.48, 0.02, -0.18]} castShadow receiveShadow>
            <icosahedronGeometry args={[0.58, 2]} />
            <meshStandardMaterial color="#1a3d33" roughness={0.85} />
          </mesh>
          <mesh position={[0.08, 0.56, 0.16]} castShadow receiveShadow>
            <icosahedronGeometry args={[0.52, 2]} />
            <meshStandardMaterial color="#2d6655" roughness={0.8} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

function PathBollard({
  position,
  glowTexture,
}: {
  position: [number, number, number];
  glowTexture: THREE.Texture;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.11, 0.12, 0.04, 16]} />
        <meshStandardMaterial color="#1a1d42" metalness={0.78} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.068, 0.074, 0.66, 16]} />
        <meshStandardMaterial color="#d49e35" metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0.72, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.12, 16]} />
        <meshStandardMaterial
          color="#ffe6a8"
          emissive="#f5c04a"
          emissiveIntensity={2.2}
          roughness={0.18}
        />
      </mesh>
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.076, 0.076, 0.04, 16]} />
        <meshStandardMaterial color="#1a1d42" metalness={0.82} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 1.6]} />
        <meshBasicMaterial map={glowTexture} transparent opacity={0.7} depthWrite={false} />
      </mesh>
    </group>
  );
}

function MarqueeCrest() {
  const vGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.54, 0.6);
    shape.lineTo(-0.28, 0.6);
    shape.lineTo(0, -0.18);
    shape.lineTo(0.28, 0.6);
    shape.lineTo(0.54, 0.6);
    shape.lineTo(0.13, -0.54);
    shape.lineTo(-0.13, -0.54);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.026,
      bevelSegments: 3,
    });
    geo.center();
    return geo;
  }, []);

  useEffect(() => () => vGeo.dispose(), [vGeo]);

  return (
    <Float speed={1.15} rotationIntensity={0.07} floatIntensity={0.12}>
      <group position={[0, 5.75, -1.62]}>
        <mesh geometry={vGeo} castShadow>
          <meshPhysicalMaterial
            color="#f5c04a"
            emissive="#8a5a08"
            emissiveIntensity={0.35}
            metalness={0.94}
            roughness={0.16}
            clearcoat={0.9}
          />
        </mesh>
        <mesh rotation={[0.08, 0, 0]}>
          <torusGeometry args={[0.88, 0.022, 14, 56]} />
          <meshStandardMaterial
            color="#7c5cff"
            emissive="#7c5cff"
            emissiveIntensity={0.75}
            metalness={0.85}
            roughness={0.2}
          />
        </mesh>
      </group>
    </Float>
  );
}

export function EventCenterEntranceScene({
  controlRef,
  isSoftwareGl,
  isMobile,
}: {
  controlRef: React.MutableRefObject<SceneControlState>;
  isSoftwareGl: boolean;
  isMobile: boolean;
}) {
  const { camera } = useThree();
  const leftDoorRef = useRef<THREE.Group | null>(null);
  const rightDoorRef = useRef<THREE.Group | null>(null);
  const foyerLightRef = useRef<THREE.PointLight | null>(null);

  const plazaStone = useMemo(() => createPlazaStoneTextures(10), []);
  const obsidianMarble = useMemo(
    () => createMarbleTextures('#121432', 'rgba(245, 192, 74, 0.24)', 2, 2),
    [],
  );
  const foyerMarble = useMemo(
    () => createMarbleTextures('#181a42', 'rgba(245, 192, 74, 0.34)', 3, 2),
    [],
  );
  const carpetTex = useMemo(() => createCarpetTextures(3), []);
  const curtainWallTex = useMemo(() => createCurtainWallTexture(), []);
  const marqueeSignTex = useMemo(() => createMarqueeSignTexture(), []);
  const skylineTex = useMemo(() => createCitySkylineTexture(), []);
  const glowPoolTex = useMemo(
    () => createRadialGlowTexture('rgba(245, 192, 74, 0.45)', 'rgba(245, 192, 74, 0)'),
    [],
  );

  useEffect(() => {
    return () => {
      plazaStone.dispose();
      obsidianMarble.dispose();
      foyerMarble.dispose();
      carpetTex.dispose();
      curtainWallTex.dispose();
      marqueeSignTex.dispose();
      skylineTex.dispose();
      glowPoolTex.dispose();
    };
  }, [
    plazaStone,
    obsidianMarble,
    foyerMarble,
    carpetTex,
    curtainWallTex,
    marqueeSignTex,
    skylineTex,
    glowPoolTex,
  ]);

  useFrame((_state, delta) => {
    const st = controlRef.current;
    const dt = Math.min(delta, 0.05);

    const targetDoorOpen = Math.min(
      1,
      Math.max(st.doorsOpenFactor, st.scrollNorm * 0.95, st.modalPush * 1.0),
    );
    const desiredAngle = targetDoorOpen * (Math.PI * 0.44);
    if (leftDoorRef.current && rightDoorRef.current) {
      leftDoorRef.current.rotation.y = THREE.MathUtils.damp(
        leftDoorRef.current.rotation.y,
        -desiredAngle,
        4.2,
        dt,
      );
      rightDoorRef.current.rotation.y = THREE.MathUtils.damp(
        rightDoorRef.current.rotation.y,
        desiredAngle,
        4.2,
        dt,
      );
    }

    if (foyerLightRef.current) {
      const targetIntensity = 7 + targetDoorOpen * 10;
      foyerLightRef.current.intensity = THREE.MathUtils.damp(
        foyerLightRef.current.intensity,
        targetIntensity,
        4,
        dt,
      );
    }

    const px = st.reducedMotion ? 0 : st.pointerX * 0.6;
    const py = st.reducedMotion ? 0 : st.pointerY * 0.2;
    const targetZ = 9.8 - st.scrollNorm * 4.0 - st.modalPush * 2.8;
    const targetY = 2.05 - py - st.scrollNorm * 0.14;
    const targetX = px;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 4.5, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 4.5, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 4.2, dt);
    _lookTarget.set(px * 0.18, 2.25, -3.5);
    camera.lookAt(_lookTarget);
  });

  return (
    <>
      <color attach="background" args={['#08091a']} />
      <fogExp2 attach="fog" args={['#08091a', 0.022]} />

      <Environment resolution={128}>
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#f5c04a"
          position={[0, 12, 8]}
          scale={[24, 6, 1]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#7c5cff"
          position={[-10, 6, 3]}
          scale={[10, 6, 1]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#ffdfa0"
          position={[10, 7, 5]}
          scale={[10, 4, 1]}
          rotation={[Math.PI / 3, -Math.PI / 4, 0]}
        />
      </Environment>

      <hemisphereLight args={['#3b3f82', '#090a1b', 0.85]} />

      <directionalLight
        position={[11, 15, 11]}
        intensity={1.55}
        color="#ffe8b8"
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={38}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={11}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      {/* Violet Rim Spotlight Accent */}
      <pointLight position={[-8, 6, 4]} intensity={9} distance={22} decay={1.6} color="#7c5cff" />

      {/* Warm Golden Atrium Interior Glow */}
      <pointLight
        ref={foyerLightRef}
        position={[0, 3.0, -4.4]}
        intensity={8}
        distance={18}
        decay={1.4}
        color="#f5c04a"
      />

      {/* Distant Midnight Skyline Silhouette */}
      <mesh position={[0, 5.5, -24]}>
        <planeGeometry args={[76, 13]} />
        <meshBasicMaterial map={skylineTex} transparent opacity={0.9} depthWrite={false} />
      </mesh>

      {/* ==================================================================== */}
      {/* ARCHITECTURAL OBSIDIAN & GOLD GRAND EVENT CENTER FACADE              */}
      {/* ==================================================================== */}
      <group position={[0, 0, -2.6]}>
        <mesh position={[-5.4, 3.7, -0.35]} castShadow receiveShadow>
          <boxGeometry args={[6.8, 7.4, 0.75]} />
          <meshStandardMaterial
            map={obsidianMarble.map}
            roughnessMap={obsidianMarble.roughnessMap}
            bumpMap={obsidianMarble.bumpMap}
            bumpScale={0.012}
            roughness={0.42}
            metalness={0.22}
          />
        </mesh>
        <mesh position={[5.4, 3.7, -0.35]} castShadow receiveShadow>
          <boxGeometry args={[6.8, 7.4, 0.75]} />
          <meshStandardMaterial
            map={obsidianMarble.map}
            roughnessMap={obsidianMarble.roughnessMap}
            bumpMap={obsidianMarble.bumpMap}
            bumpScale={0.012}
            roughness={0.42}
            metalness={0.22}
          />
        </mesh>

        {/* Architectural Cornice & Illuminated Gold Trim */}
        <mesh position={[0, 7.48, -0.15]} castShadow receiveShadow>
          <boxGeometry args={[17.8, 0.26, 1.15]} />
          <meshStandardMaterial color="#16193d" roughness={0.4} metalness={0.35} />
        </mesh>
        <mesh position={[0, 7.34, 0.43]}>
          <boxGeometry args={[17.8, 0.045, 0.045]} />
          <meshStandardMaterial
            color="#f5c04a"
            emissive="#f5c04a"
            emissiveIntensity={0.65}
            metalness={0.85}
            roughness={0.2}
          />
        </mesh>

        <mesh position={[0, 5.65, -0.22]} castShadow receiveShadow>
          <boxGeometry args={[4.6, 3.7, 0.9]} />
          <meshStandardMaterial
            map={obsidianMarble.map}
            roughnessMap={obsidianMarble.roughnessMap}
            roughness={0.4}
            metalness={0.25}
          />
        </mesh>

        {[-6.8, -5.25, -3.75, 3.75, 5.25, 6.8].map((px) => (
          <mesh key={px} position={[px, 3.7, 0.06]} castShadow receiveShadow>
            <boxGeometry args={[0.32, 7.4, 0.16]} />
            <meshStandardMaterial color="#191d47" roughness={0.45} metalness={0.35} />
          </mesh>
        ))}

        {/* Luminous Curtain-Wall Bays */}
        {[-6.0, -4.5, -3.0, 3.0, 4.5, 6.0].map((bx) => (
          <group key={bx} position={[bx, 3.1, 0.03]}>
            <mesh>
              <planeGeometry args={[1.18, 4.9]} />
              <meshPhysicalMaterial
                map={curtainWallTex}
                emissiveMap={curtainWallTex}
                emissive="#ffd27d"
                emissiveIntensity={0.35}
                roughness={0.12}
                metalness={0.25}
                clearcoat={0.9}
                reflectivity={0.9}
              />
            </mesh>
            {[-1.2, 0.1, 1.35].map((my) => (
              <mesh key={my} position={[0, my, 0.025]} castShadow>
                <boxGeometry args={[1.22, 0.055, 0.05]} />
                <meshStandardMaterial color="#f5c04a" metalness={0.88} roughness={0.22} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Monumental Fluted Marble & Gold Columns */}
        {[-2.3, 2.3].map((cx) => (
          <group key={cx} position={[cx, 0, 0.4]}>
            <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.74, 0.44, 0.74]} />
              <meshStandardMaterial color="#1a1e47" roughness={0.45} metalness={0.3} />
            </mesh>
            <mesh position={[0, 2.28, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.25, 0.28, 3.68, 24]} />
              <meshStandardMaterial
                map={obsidianMarble.map}
                roughnessMap={obsidianMarble.roughnessMap}
                bumpMap={obsidianMarble.bumpMap}
                bumpScale={0.01}
                roughness={0.36}
                metalness={0.25}
              />
            </mesh>
            <mesh position={[0, 0.5, 0]} castShadow>
              <cylinderGeometry args={[0.32, 0.32, 0.12, 24]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.92} roughness={0.2} />
            </mesh>
            <mesh position={[0, 4.05, 0]} castShadow>
              <cylinderGeometry args={[0.35, 0.28, 0.16, 24]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.92} roughness={0.2} />
            </mesh>
          </group>
        ))}

        {/* Cantilevered Marquee Canopy + Glowing Gold VENUZA Sign */}
        <group position={[0, 4.22, 1.38]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[6.6, 0.3, 2.9]} />
            <meshStandardMaterial color="#14173c" roughness={0.38} metalness={0.35} />
          </mesh>
          <mesh position={[0, -0.155, 0]}>
            <boxGeometry args={[6.2, 0.02, 2.55]} />
            <meshStandardMaterial
              color="#2d1d4f"
              emissive="#f5c04a"
              emissiveIntensity={0.18}
              roughness={0.45}
            />
          </mesh>
          <mesh position={[0, 0.52, 1.38]}>
            <planeGeometry args={[4.4, 1.1]} />
            <meshBasicMaterial map={marqueeSignTex} transparent depthWrite={false} />
          </mesh>
          <mesh position={[0, 0, 1.46]}>
            <boxGeometry args={[6.62, 0.055, 0.03]} />
            <meshStandardMaterial
              color="#f5c04a"
              emissive="#f5c04a"
              emissiveIntensity={0.6}
              metalness={0.9}
              roughness={0.18}
            />
          </mesh>
        </group>

        <MarqueeCrest />

        {/* ================================================================== */}
        {/* GLOWING GRAND ATRIUM FOYER VISIBLE THROUGH GLASS DOORS             */}
        {/* ================================================================== */}
        <group position={[0, 0, -2.4]}>
          <mesh position={[0, 2.6, -2.0]} receiveShadow>
            <planeGeometry args={[7.0, 5.2]} />
            <meshStandardMaterial color="#19163d" roughness={0.45} />
          </mesh>
          {[-2.1, 2.1].map((ix) => (
            <mesh key={ix} position={[ix, 2.5, -1.2]}>
              <cylinderGeometry args={[0.2, 0.22, 5.0, 18]} />
              <meshStandardMaterial
                map={foyerMarble.map}
                roughnessMap={foyerMarble.roughnessMap}
                roughness={0.28}
                metalness={0.25}
              />
            </mesh>
          ))}
          <group position={[0, 0.26, -1.2]}>
            <mesh position={[0, 0.52, 0]}>
              <boxGeometry args={[2.2, 1.04, 0.65]} />
              <meshStandardMaterial
                map={foyerMarble.map}
                roughnessMap={foyerMarble.roughnessMap}
                roughness={0.26}
                metalness={0.28}
              />
            </mesh>
            <mesh position={[0, 1.06, 0]}>
              <boxGeometry args={[2.3, 0.05, 0.72]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.92} roughness={0.18} />
            </mesh>
          </group>
          <group position={[0, 3.65, -0.35]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.18, 0.036, 12, 48]} />
              <meshStandardMaterial
                color="#f5c04a"
                emissive="#f5c04a"
                emissiveIntensity={1.1}
                metalness={0.9}
                roughness={0.16}
              />
            </mesh>
            <mesh position={[0, -0.22, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.72, 0.028, 12, 40]} />
              <meshStandardMaterial
                color="#ffe08a"
                emissive="#f5c04a"
                emissiveIntensity={1.25}
                metalness={0.92}
                roughness={0.14}
              />
            </mesh>
          </group>
          <mesh position={[0, 0.26, -0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[7.0, 4.4]} />
            <meshStandardMaterial
              map={foyerMarble.map}
              roughnessMap={foyerMarble.roughnessMap}
              roughness={0.22}
              metalness={0.25}
            />
          </mesh>
        </group>

        {/* Glass Transom Above the Double Doors */}
        <group position={[0, 4.02, 0.05]}>
          <mesh>
            <boxGeometry args={[3.35, 0.44, 0.06]} />
            <meshPhysicalMaterial
              color="#9cb4ff"
              transparent
              opacity={0.34}
              roughness={0.08}
              clearcoat={1}
            />
          </mesh>
          <mesh position={[0, -0.23, 0]}>
            <boxGeometry args={[3.42, 0.06, 0.1]} />
            <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.2} />
          </mesh>
        </group>

        {/* Left Swinging Clear Glass & Gold Door */}
        <group ref={leftDoorRef} position={[-1.65, 0.28, 0.05]}>
          <group position={[0.81, 1.75, 0]}>
            <mesh>
              <boxGeometry args={[1.58, 3.46, 0.06]} />
              <meshPhysicalMaterial
                color="#a8beff"
                transparent
                opacity={0.28}
                roughness={0.06}
                metalness={0.18}
                clearcoat={1.0}
              />
            </mesh>
            <mesh position={[0, 1.71, 0]}>
              <boxGeometry args={[1.62, 0.08, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0, -1.66, 0]}>
              <boxGeometry args={[1.62, 0.2, 0.09]} />
              <meshStandardMaterial color="#c9962c" metalness={0.9} roughness={0.24} />
            </mesh>
            <mesh position={[-0.78, 0, 0]}>
              <boxGeometry args={[0.07, 3.48, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0.78, 0, 0]}>
              <boxGeometry args={[0.06, 3.48, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0.62, 0, 0.09]}>
              <cylinderGeometry args={[0.024, 0.024, 1.38, 12]} />
              <meshStandardMaterial color="#ffe08a" metalness={0.94} roughness={0.14} />
            </mesh>
          </group>
        </group>

        {/* Right Swinging Clear Glass & Gold Door */}
        <group ref={rightDoorRef} position={[1.65, 0.28, 0.05]}>
          <group position={[-0.81, 1.75, 0]}>
            <mesh>
              <boxGeometry args={[1.58, 3.46, 0.06]} />
              <meshPhysicalMaterial
                color="#a8beff"
                transparent
                opacity={0.28}
                roughness={0.06}
                metalness={0.18}
                clearcoat={1.0}
              />
            </mesh>
            <mesh position={[0, 1.71, 0]}>
              <boxGeometry args={[1.62, 0.08, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0, -1.66, 0]}>
              <boxGeometry args={[1.62, 0.2, 0.09]} />
              <meshStandardMaterial color="#c9962c" metalness={0.9} roughness={0.24} />
            </mesh>
            <mesh position={[-0.78, 0, 0]}>
              <boxGeometry args={[0.06, 3.48, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0.78, 0, 0]}>
              <boxGeometry args={[0.07, 3.48, 0.09]} />
              <meshStandardMaterial color="#f5c04a" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[-0.62, 0, 0.09]}>
              <cylinderGeometry args={[0.024, 0.024, 1.38, 12]} />
              <meshStandardMaterial color="#ffe08a" metalness={0.94} roughness={0.14} />
            </mesh>
          </group>
        </group>

        {/* Stepped Midnight Granite Arrival Plinths with Gold Nosing */}
        {[
          { y: 0.05, z: 1.5, w: 6.4, d: 3.15 },
          { y: 0.14, z: 1.08, w: 5.5, d: 2.32 },
          { y: 0.23, z: 0.66, w: 4.65, d: 1.52 },
        ].map((step, i) => (
          <group key={i} position={[0, step.y, step.z]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[step.w, 0.09, step.d]} />
              <meshStandardMaterial
                map={obsidianMarble.map}
                roughnessMap={obsidianMarble.roughnessMap}
                roughness={0.42}
                metalness={0.22}
              />
            </mesh>
            <mesh position={[0, 0.036, step.d / 2 + 0.004]}>
              <boxGeometry args={[step.w, 0.016, 0.01]} />
              <meshStandardMaterial
                color="#f5c04a"
                emissive="#f5c04a"
                emissiveIntensity={0.4}
                metalness={0.9}
                roughness={0.2}
              />
            </mesh>
          </group>
        ))}

        {/* Royal Crimson & Gold Gala Carpet Runner */}
        <mesh position={[0, 0.022, 5.1]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[2.35, 6.4]} />
          <meshStandardMaterial
            map={carpetTex.map}
            roughnessMap={carpetTex.roughnessMap}
            bumpMap={carpetTex.bumpMap}
            bumpScale={0.01}
            roughness={0.86}
          />
        </mesh>
        <mesh position={[0, 0.285, 0.7]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[2.35, 1.8]} />
          <meshStandardMaterial
            map={carpetTex.map}
            roughnessMap={carpetTex.roughnessMap}
            bumpMap={carpetTex.bumpMap}
            bumpScale={0.01}
            roughness={0.86}
          />
        </mesh>

        <StanchionRopePair zPos={2.7} />
        <StanchionRopePair zPos={4.7} />

        <OrnamentalPlanterTree
          position={[-4.55, 0, 1.9]}
          seedOffset={0.4}
          reducedMotion={controlRef.current.reducedMotion}
        />
        <OrnamentalPlanterTree
          position={[4.55, 0, 1.9]}
          seedOffset={2.1}
          reducedMotion={controlRef.current.reducedMotion}
        />
        <OrnamentalPlanterTree
          position={[-7.6, 0, 4.6]}
          seedOffset={3.7}
          reducedMotion={controlRef.current.reducedMotion}
        />
        <OrnamentalPlanterTree
          position={[7.6, 0, 4.6]}
          seedOffset={5.0}
          reducedMotion={controlRef.current.reducedMotion}
        />

        {[-2.85, 2.85].map((bx) =>
          [2.0, 4.3, 6.6].map((bz) => (
            <PathBollard
              key={`${bx}-${bz}`}
              position={[bx, 0, bz]}
              glowTexture={glowPoolTex}
            />
          )),
        )}
      </group>

      {/* Dark Granite Curb & Valet Driveway */}
      <mesh position={[0, 0.035, 6.2]} receiveShadow>
        <boxGeometry args={[42, 0.07, 0.28]} />
        <meshStandardMaterial color="#181b40" roughness={0.5} metalness={0.25} />
      </mesh>
      <mesh position={[0, -0.015, 10.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[52, 8.6]} />
        <meshStandardMaterial color="#0b0d24" roughness={0.62} />
      </mesh>

      {/* Glossy Reflective Arrival Forecourt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -4.5]} receiveShadow>
        <planeGeometry args={[48, 22]} />
        {isSoftwareGl ? (
          <meshStandardMaterial
            map={plazaStone.map}
            roughnessMap={plazaStone.roughnessMap}
            bumpMap={plazaStone.bumpMap}
            bumpScale={0.016}
            metalness={0.28}
            roughness={0.35}
          />
        ) : (
          <MeshReflectorMaterial
            map={plazaStone.map}
            roughnessMap={plazaStone.roughnessMap}
            bumpMap={plazaStone.bumpMap}
            bumpScale={0.016}
            blur={[260, 80]}
            resolution={512}
            mixBlur={0.9}
            mixStrength={22}
            roughness={0.35}
            depthScale={0.8}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#191d42"
            metalness={0.32}
            mirror={0.42}
          />
        )}
      </mesh>

      {/* Floating Golden Stage Light Particles */}
      {!controlRef.current.reducedMotion && (
        <Sparkles
          count={isMobile ? 28 : 56}
          scale={[14, 6, 12]}
          size={isMobile ? 1.8 : 1.5}
          speed={0.22}
          opacity={0.65}
          color="#f5c04a"
          position={[0, 2.8, 1.5]}
        />
      )}
    </>
  );
}
