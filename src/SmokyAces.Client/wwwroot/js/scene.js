// The 1970s back room: carpet, panelling, a walnut table with an orange vinyl rail, a hanging lamp, and the props.
import * as T from './textures.js?v=1797640014';
import { TABLE_Y, FELT_A, FELT_B } from './layout.js?v=1797640014';

const C3 = (r, g, b) => new BABYLON.Color3(r / 255, g / 255, b / 255);

function std(scene, name, { color, tex, spec = 0.1, specPower = 32, emissive, alpha, uScale, vScale } = {}) {
    const m = new BABYLON.StandardMaterial(name, scene);
    if (tex) {
        m.diffuseTexture = tex;
        if (uScale) tex.uScale = uScale;
        if (vScale) tex.vScale = vScale;
    }
    if (color) m.diffuseColor = color;
    m.specularColor = new BABYLON.Color3(spec, spec, spec);
    m.specularPower = specPower;
    if (emissive) m.emissiveColor = emissive;
    if (alpha !== undefined) m.alpha = alpha;
    return m;
}

function ellipsePath(a, b, y, n = 96) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2;
        pts.push(new BABYLON.Vector3(Math.cos(t) * a, y, Math.sin(t) * b));
    }
    return pts;
}

export function buildScene(engine, canvas) {
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.05, 0.025, 0.012, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    scene.fogColor = new BABYLON.Color3(0.16, 0.08, 0.04);
    scene.fogDensity = 0.012;
    scene.ambientColor = new BABYLON.Color3(0.3, 0.18, 0.1);

    // ------------------------------------------------------------ camera
    const camera = new BABYLON.ArcRotateCamera('cam', -Math.PI / 2, 0.98, 5.0, new BABYLON.Vector3(0, 0.9, -0.5), scene);
    camera.fov = 0.85;
    camera.minZ = 0.1; camera.maxZ = 60;
    camera.lowerRadiusLimit = 4.2; camera.upperRadiusLimit = 9;
    camera.lowerAlphaLimit = -Math.PI / 2 - 0.55; camera.upperAlphaLimit = -Math.PI / 2 + 0.55;
    camera.lowerBetaLimit = 0.5; camera.upperBetaLimit = 1.25;
    camera.panningSensibility = 0;
    camera.wheelPrecision = 60;
    camera.inertia = 0.88;
    camera.attachControl(canvas, true);
    const baseRadius = 6.3;
    const fit = () => {
        const aspect = engine.getRenderWidth() / engine.getRenderHeight();
        camera.radius = Math.min(camera.upperRadiusLimit, baseRadius * Math.max(1, 1.62 / aspect));
    };
    fit();

    // ------------------------------------------------------------ lights
    const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, -0.2), scene);
    hemi.intensity = 0.95; hemi.diffuse = C3(255, 214, 170); hemi.groundColor = C3(70, 36, 18);

    const spot = new BABYLON.SpotLight('lamp', new BABYLON.Vector3(0, 4.3, 0.0), new BABYLON.Vector3(0, -1, 0), 2.5, 2.2, scene);
    spot.diffuse = C3(255, 205, 140); spot.specular = C3(255, 220, 170); spot.intensity = 5.0;
    const shadow = new BABYLON.ShadowGenerator(2048, spot);
    shadow.useBlurExponentialShadowMap = true;
    shadow.blurKernel = 14;
    shadow.depthScale = 80;
    shadow.darkness = 0.35;

    const fill = new BABYLON.PointLight('fill', new BABYLON.Vector3(-4.5, 2.6, -3), scene);
    fill.diffuse = C3(255, 150, 70); fill.intensity = 0.7; fill.range = 14;
    const fill2 = new BABYLON.PointLight('fill2', new BABYLON.Vector3(4.5, 2.4, 3.5), scene);
    fill2.diffuse = C3(230, 130, 60); fill2.intensity = 0.6; fill2.range = 14;

    // ------------------------------------------------------------ room
    const carpet = std(scene, 'carpet', { tex: T.toTexture(scene, T.carpetCanvas(), { wrap: true, name: 'carpet' }), spec: 0, uScale: 2, vScale: 2 });
    const floor = BABYLON.MeshBuilder.CreateGround('floor', { width: 22, height: 22 }, scene);
    floor.material = carpet; floor.receiveShadows = true;

    const wallTex = T.toTexture(scene, T.wallCanvas(), { wrap: true, name: 'wall' });
    const wallMat = std(scene, 'wall', { tex: wallTex, spec: 0.02, uScale: 5, vScale: 1.4 });
    const wainscot = std(scene, 'wainscot', { tex: T.toTexture(scene, T.woodCanvas([70, 38, 18], 9), { wrap: true, name: 'wainscot' }), spec: 0.12, uScale: 4, vScale: 1 });
    const walls = [
        { pos: [0, 2.6, 7], rot: 0, w: 22 }, { pos: [0, 2.6, -9], rot: Math.PI, w: 22 },
        { pos: [-9, 2.6, 0], rot: -Math.PI / 2, w: 22 }, { pos: [9, 2.6, 0], rot: Math.PI / 2, w: 22 },
    ];
    for (const w of walls) {
        const m = BABYLON.MeshBuilder.CreatePlane('wall', { width: w.w, height: 5.2 }, scene);
        m.position.set(...w.pos); m.rotation.y = w.rot; m.material = wallMat;
        const rail = BABYLON.MeshBuilder.CreatePlane('wainscot', { width: w.w, height: 1.5 }, scene);
        rail.position.set(w.pos[0] + Math.sin(w.rot) * -0.02 * -1, 0.75, w.pos[2]);
        rail.rotation.y = w.rot;
        // nudge the wainscot slightly into the room so it sits in front of the wallpaper
        rail.position.x = w.pos[0] - Math.sin(w.rot) * 0.03;
        rail.position.z = w.pos[2] - Math.cos(w.rot) * 0.03;
        rail.material = wainscot;
    }
    const ceiling = BABYLON.MeshBuilder.CreatePlane('ceiling', { width: 22, height: 22 }, scene);
    ceiling.position.y = 5.2; ceiling.rotation.x = -Math.PI / 2;
    ceiling.material = std(scene, 'ceil', { color: C3(60, 34, 20), spec: 0 });

    // framed western prints on the back wall: a cowboy and a horse
    const prints = [[-3.4, T.cowboyArt()], [3.4, T.horseArt()]];
    for (const [x, canvasArt] of prints) {
        const frame = BABYLON.MeshBuilder.CreateBox('frame', { width: 1.5, height: 1.66, depth: 0.08 }, scene);
        frame.position.set(x, 2.45, 6.92); frame.material = std(scene, 'frameMat', { color: C3(60, 30, 12) });
        const pic = BABYLON.MeshBuilder.CreatePlane('pic', { width: 1.3, height: 1.46 }, scene);
        pic.position.set(x, 2.45, 6.87);
        pic.material = std(scene, 'art', { tex: T.toTexture(scene, canvasArt), spec: 0, emissive: C3(70, 55, 40) });
    }

    // a lit floor lamp in each back corner
    const lampMat = std(scene, 'floorLamp', { color: C3(30, 18, 10) });
    const shadeMat = std(scene, 'floorShade', { color: C3(240, 160, 60), emissive: C3(230, 130, 40), spec: 0, alpha: 0.95 });
    for (const x of [-6.2, 6.2]) {
        const pole = BABYLON.MeshBuilder.CreateCylinder('pole', { diameter: 0.07, height: 2.6, tessellation: 10 }, scene);
        pole.position.set(x, 1.3, 5.8); pole.material = lampMat;
        const base = BABYLON.MeshBuilder.CreateCylinder('lbase', { diameterTop: 0.2, diameterBottom: 0.6, height: 0.1, tessellation: 20 }, scene);
        base.position.set(x, 0.05, 5.8); base.material = lampMat;
        const shade = BABYLON.MeshBuilder.CreateCylinder('shade', { diameterTop: 0.45, diameterBottom: 0.9, height: 0.7, tessellation: 96, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        shade.position.set(x, 2.75, 5.8); shade.material = shadeMat;
        const l = new BABYLON.PointLight('fl', new BABYLON.Vector3(x, 2.7, 5.4), scene);
        l.diffuse = C3(255, 150, 60); l.intensity = 0.4; l.range = 9;
    }

    // ------------------------------------------------------------ the table
    const walnut = std(scene, 'walnut', { tex: T.toTexture(scene, T.woodCanvas([96, 54, 27], 3), { wrap: true, name: 'walnut' }), spec: 0.3, specPower: 48 });
    const vinyl = std(scene, 'vinyl', { tex: T.toTexture(scene, T.vinylCanvas(), { wrap: true, name: 'vinyl' }), spec: 0.16, specPower: 40, uScale: 1, vScale: 8 });

    const feltTex = T.toTexture(scene, T.feltCanvas(), { wrap: true, name: 'felt' });
    feltTex.uScale = 3; feltTex.vScale = 2;
    const felt = BABYLON.MeshBuilder.CreateDisc('felt', { radius: 1, tessellation: 96 }, scene);
    felt.rotation.x = Math.PI / 2;
    felt.scaling.set(FELT_A, FELT_B, 1);
    felt.position.y = TABLE_Y;
    felt.material = std(scene, 'feltMat', { tex: feltTex, spec: 0.02 });
    felt.receiveShadows = true;
    // (disc UVs are 0..1 across the disc; scale the texture to taste)

    const decal = BABYLON.MeshBuilder.CreateDisc('decal', { radius: 1, tessellation: 96 }, scene);
    decal.rotation.x = Math.PI / 2;
    decal.scaling.set(FELT_A, FELT_B, 1);
    decal.position.y = TABLE_Y + 0.002;
    const decalTex = T.toTexture(scene, T.feltDecalCanvas(), { name: 'decal' });
    decalTex.hasAlpha = true;
    const decalMat = std(scene, 'decalMat', { tex: decalTex, spec: 0 });
    decalMat.useAlphaFromDiffuseTexture = true;
    decalMat.diffuseTexture.hasAlpha = true;
    decalMat.emissiveColor = C3(40, 30, 10);
    decal.material = decalMat;
    decal.receiveShadows = true;
    decal.isPickable = false;

    // padded vinyl rail: a circle swept round an ellipse, built as a closed ribbon so shading wraps with no seam
    const RA = FELT_A + 0.14, RB = FELT_B + 0.14, RY = TABLE_Y + 0.02, SEG = 128, RING = 28;
    const railRings = [];
    for (let k = 0; k <= RING; k++) {
        const phi = (k / RING) * Math.PI * 2, out = Math.cos(phi) * 0.2, up = Math.sin(phi) * 0.15, ring = [];
        for (let i = 0; i < SEG; i++) {
            const t = (i / SEG) * Math.PI * 2;
            let nx = Math.cos(t) / RA, nz = Math.sin(t) / RB;
            const len = Math.hypot(nx, nz); nx /= len; nz /= len;
            ring.push(new BABYLON.Vector3(Math.cos(t) * RA + nx * out, RY + up, Math.sin(t) * RB + nz * out));
        }
        railRings.push(ring);
    }
    const rail = BABYLON.MeshBuilder.CreateRibbon('rail', { pathArray: railRings, closePath: true, closeArray: true, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    rail.material = vinyl; rail.receiveShadows = true;
    shadow.addShadowCaster(rail);

    // wooden apron
    const apron = BABYLON.MeshBuilder.CreateCylinder('apron', { diameter: 2, height: 0.3, tessellation: 96 }, scene);
    apron.scaling.set(FELT_A + 0.36, 1, FELT_B + 0.36);
    apron.position.y = TABLE_Y - 0.17;
    apron.material = walnut;
    shadow.addShadowCaster(apron);
    const skirt = BABYLON.MeshBuilder.CreateCylinder('skirt', { diameter: 2, height: 0.12, tessellation: 96 }, scene);
    skirt.scaling.set(FELT_A + 0.22, 1, FELT_B + 0.22);
    skirt.position.y = TABLE_Y - 0.4;
    skirt.material = walnut;

    // splayed, tapered legs with brass feet
    const brass = std(scene, 'brass', { color: C3(200, 150, 50), spec: 0.9, specPower: 60 });
    for (const [x, z] of [[-1.9, -0.95], [1.9, -0.95], [-1.9, 0.95], [1.9, 0.95]]) {
        const leg = BABYLON.MeshBuilder.CreateCylinder('leg', { diameterTop: 0.34, diameterBottom: 0.16, height: 0.85, tessellation: 20 }, scene);
        leg.position.set(x, 0.5, z); leg.material = walnut; shadow.addShadowCaster(leg);
        const foot = BABYLON.MeshBuilder.CreateCylinder('foot', { diameterTop: 0.17, diameterBottom: 0.2, height: 0.08, tessellation: 16 }, scene);
        foot.position.set(x, 0.04, z); foot.material = brass;
    }

    // ------------------------------------------------------------ hanging lamp
    const cord = BABYLON.MeshBuilder.CreateCylinder('cord', { diameter: 0.03, height: 1.8, tessellation: 6 }, scene);
    cord.position.set(0, 4.3, 0); cord.material = lampMat;
    const hangShade = BABYLON.MeshBuilder.CreateCylinder('hang', { diameterTop: 0.5, diameterBottom: 2.0, height: 0.8, tessellation: 128, sideOrientation: BABYLON.Mesh.DOUBLESIDE, cap: BABYLON.Mesh.NO_CAP }, scene);
    hangShade.position.set(0, 3.55, 0);
    hangShade.material = std(scene, 'hangMat', { color: C3(46, 125, 62), emissive: C3(22, 70, 32), spec: 0.15, alpha: 1 });
    const bulb = BABYLON.MeshBuilder.CreateSphere('bulb', { diameter: 0.3, segments: 12 }, scene);
    bulb.position.set(0, 3.45, 0); bulb.material = std(scene, 'bulbMat', { color: C3(255, 240, 200), emissive: C3(255, 235, 180) });
    hangShade.isPickable = false;

    // ------------------------------------------------------------ props
    const props = buildProps(scene, shadow);

    // ------------------------------------------------------------ smoke and haze
    const smokeTex = T.toTexture(scene, T.glowCanvas('225,222,215'), { name: 'smoke' });
    smokeTex.hasAlpha = true;
    const noise = new BABYLON.NoiseProceduralTexture('smokeNoise', 256, scene);
    noise.animationSpeedFactor = 1.5; noise.brightness = 0.5; noise.octaves = 4; noise.persistence = 0.7;
    function stream(name, pos, rate, life) {
        const ps = new BABYLON.ParticleSystem(name, 1500, scene);
        ps.particleTexture = smokeTex;
        ps.emitter = pos.clone();
        ps.minEmitBox = ps.maxEmitBox = BABYLON.Vector3.Zero();
        ps.color1 = new BABYLON.Color4(0.85, 0.85, 0.85, 0.14); ps.color2 = new BABYLON.Color4(0.7, 0.7, 0.72, 0.09);
        ps.colorDead = new BABYLON.Color4(0.7, 0.7, 0.7, 0);
        ps.addSizeGradient(0, 0.016); ps.addSizeGradient(0.5, 0.04); ps.addSizeGradient(1, 0.09);
        ps.minLifeTime = life * 0.8; ps.maxLifeTime = life;
        ps.emitRate = rate;
        ps.direction1 = new BABYLON.Vector3(-0.005, 0.2, -0.005); ps.direction2 = new BABYLON.Vector3(0.005, 0.26, 0.005);
        ps.minEmitPower = 1; ps.maxEmitPower = 1;
        ps.gravity = new BABYLON.Vector3(0, 0.02, 0);
        ps.noiseTexture = noise;
        ps.noiseStrength = new BABYLON.Vector3(0.035, 0.005, 0.035);
        ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
        ps.start();
        return ps;
    }
    stream('cigSmoke', props.ember.position, 160, 6);
    // a thinner wisp rising from a smouldering butt
    stream('buttSmoke', new BABYLON.Vector3(props.ember.position.x - 0.16, props.ember.position.y - 0.02, props.ember.position.z + 0.1), 50, 4.5);

    // ------------------------------------------------------------ reflections for the glass: a one-off cube capture of the room
    const probe = new BABYLON.ReflectionProbe('probe', 256, scene);
    probe.position = new BABYLON.Vector3(0, 1.4, 0);
    const skip = new Set();
    for (const n of props.excluded) n.getChildMeshes(false).forEach(m => skip.add(m));
    scene.meshes.forEach(m => { if (!skip.has(m) && m.isVisible !== false) probe.renderList.push(m); });
    probe.cubeTexture.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    for (const m of props.envMats) m.reflectionTexture = probe.cubeTexture;

    // ------------------------------------------------------------ post: vignette, bloom, grain, a warm grade
    const pipeline = new BABYLON.DefaultRenderingPipeline('pipe', true, scene, [camera]);
    pipeline.fxaaEnabled = false; pipeline.samples = 4;
    pipeline.bloomEnabled = false; pipeline.bloomThreshold = 0.95; pipeline.bloomWeight = 0.18; pipeline.bloomKernel = 48;
    pipeline.imageProcessingEnabled = true;
    const ip = pipeline.imageProcessing;
    ip.vignetteEnabled = true; ip.vignetteWeight = 3.2; ip.vignetteStretch = 0.5;
    ip.vignetteColor = new BABYLON.Color4(0.06, 0.02, 0, 0);
    ip.contrast = 1.12; ip.exposure = 1.25;
    ip.toneMappingEnabled = true; ip.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipeline.grainEnabled = true; pipeline.grain.intensity = 5; pipeline.grain.animated = true;
    pipeline.chromaticAberrationEnabled = false; pipeline.chromaticAberration.aberrationAmount = 2.5;

    return { scene, camera, shadow, fit, props, spot, pipeline };
}

function buildProps(scene, shadow) {
    // ---------- whiskey tumbler (front-left corner of the felt): thick-based, tapered, real wall thickness
    const envMats = [];
    const pbrGlass = (name, color, alpha, rough = 0.03) => {
        const m = new BABYLON.PBRMaterial(name, scene);
        m.albedoColor = color; m.metallic = 0; m.roughness = rough; m.alpha = alpha;
        m.backFaceCulling = false; m.twoSidedLighting = true;
        m.useRadianceOverAlpha = true; m.useSpecularOverAlpha = true;
        m.environmentIntensity = 0.9; m.indexOfRefraction = 1.5;
        envMats.push(m);
        return m;
    };
    const P = pts => pts.map(([r, y]) => new BABYLON.Vector3(r, y, 0));
    // square-ish rocks glass: rounded-square (superellipse) cross-section, clear walls, heavy solid base, short pour, no ice
    const sq = (h, n = 4.5) => {
        const pts = [], N = 96, e = 2 / n;
        for (let i = 0; i <= N; i++) {
            const t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
            pts.push(new BABYLON.Vector3(h * Math.sign(c) * Math.abs(c) ** e, 0, h * Math.sign(s) * Math.abs(s) ** e));
        }
        return pts;
    };
    const rings = list => list.map(([h, y]) => sq(Math.max(h, 0.0005)).map(p => new BABYLON.Vector3(p.x, y, p.z)));
    const ribbon = (name, list, mat) => {
        const m = BABYLON.MeshBuilder.CreateRibbon(name, { pathArray: rings(list), closePath: false, closeArray: false, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        m.material = mat; return m;
    };
    const glassMat = pbrGlass('tumblerGlass', new BABYLON.Color3(0.95, 0.98, 0.98), 0.035, 0.004);
    glassMat.environmentIntensity = 0.55; glassMat.useRadianceOverAlpha = false;
    const outer = ribbon('tumblerOuter', [[0.1, 0.0], [0.118, 0.006], [0.126, 0.02], [0.133, 0.1], [0.157, 0.4], [0.16, 0.408], [0.156, 0.416]], glassMat);
    const inner = ribbon('tumblerInner', [[0.156, 0.416], [0.152, 0.412], [0.15, 0.4], [0.125, 0.13], [0.118, 0.12]], glassMat);
    // the thick solid base catches more light than the thin walls
    const baseSlab = ribbon('tumblerBase', [[0.112, 0.006], [0.122, 0.03], [0.126, 0.118]], pbrGlass('baseGlass', new BABYLON.Color3(0.93, 0.97, 0.97), 0.07, 0.004));
    // whiskey: bright orange-amber, a short pour like a neat measure
    const wm = new BABYLON.StandardMaterial('whiskeyMat', scene);
    wm.diffuseColor = new BABYLON.Color3(0.36, 0.2, 0.0);
    wm.emissiveColor = new BABYLON.Color3(0.32, 0.17, 0.0);
    wm.specularColor = new BABYLON.Color3(0.08, 0.06, 0.04); wm.specularPower = 120;
    wm.alpha = 0.78; wm.backFaceCulling = true;
    const liquid = ribbon('whiskey', [[0.114, 0.122], [0.12, 0.14], [0.136, 0.235]], wm);
    liquid.alphaIndex = 10;
    const sm = new BABYLON.StandardMaterial('surfaceMat', scene);
    sm.diffuseColor = new BABYLON.Color3(0.32, 0.17, 0.0); sm.emissiveColor = new BABYLON.Color3(0.2, 0.1, 0.0);
    sm.specularColor = new BABYLON.Color3(0.05, 0.04, 0.03); sm.alpha = 0.4; sm.backFaceCulling = false;
    const surface = ribbon('whiskeySurface', [[0.0, 0.235], [0.136, 0.235]], sm);
    // EXPERIMENT: ice cube in the whiskey. Set WHISKEY_ICE to false (or restore backups/scene.js.no-ice) to roll back.
    const WHISKEY_ICE = true;
    const iceA = new BABYLON.TransformNode('iceA', scene), iceB = new BABYLON.TransformNode('iceB', scene);
    if (WHISKEY_ICE) {
        const iceMat = pbrGlass('iceMat', new BABYLON.Color3(0.8, 0.92, 1.0), 0.09, 0.01);
        iceMat.environmentIntensity = 1.1;
        const cube = BABYLON.MeshBuilder.CreateBox('ice', { size: 0.11 }, scene);
        cube.position.set(0.0, 0.18, 0.0); cube.rotation.set(0.12, 0.55, 0.08);
        cube.material = iceMat; cube.parent = iceA;
    }
    const glass = new BABYLON.TransformNode('glassRoot', scene);
    for (const m of [outer, inner, baseSlab, liquid, surface, iceA, iceB]) m.parent = glass;
    glass.position.set(-1.35, TABLE_Y, -1.25);

    // ---------- ashtray: heavy square brown glass with rounded corners, thick walls and a sloped well
    const tray3d = new BABYLON.TransformNode('trayRoot', scene);
    const half = 0.23, cr = 0.07, ring = [];   // rounded-square outline with outward normals
    for (let c = 0; c < 4; c++) {
        const cx = (c === 0 || c === 3 ? 1 : -1) * (half - cr), cz = (c < 2 ? 1 : -1) * (half - cr);
        const start = [0, Math.PI / 2, Math.PI, Math.PI * 1.5][c];
        for (let i = 0; i <= 6; i++) {
            const a = start + (i / 6) * (Math.PI / 2);
            ring.push({ x: cx + Math.cos(a) * cr, z: cz + Math.sin(a) * cr, nx: Math.cos(a), nz: Math.sin(a) });
        }
    }
    ring.push(ring[0]);
    // [inward offset, height]: outer wall up, rounded rim, sloped well, floor
    const profile = [[0, 0.0], [0, 0.09], [0.008, 0.097], [0.028, 0.097], [0.036, 0.09], [0.048, 0.062], [0.064, 0.045], [0.064, 0.0], [0, 0.0]];
    const wall = BABYLON.MeshBuilder.CreateRibbon('trayWall', {
        pathArray: profile.map(([off, y]) => ring.map(p => new BABYLON.Vector3(p.x - p.nx * off, y, p.z - p.nz * off))),
        closePath: true, sideOrientation: BABYLON.Mesh.DOUBLESIDE,
    }, scene);
    const brownGlass = pbrGlass('brownGlass', new BABYLON.Color3(0.2, 0.09, 0.03), 0.95, 0.03);
    wall.material = brownGlass; wall.parent = tray3d;
    const base = BABYLON.MeshBuilder.CreateBox('trayBase', { width: 0.36, height: 0.045, depth: 0.36 }, scene);
    base.position.y = 0.0225; base.material = std(scene, 'trayBaseMat', { color: C3(30, 16, 8), spec: 0.3, specPower: 60 }); base.parent = tray3d;
    const ash = BABYLON.MeshBuilder.CreateGround('ash', { width: 0.36, height: 0.36 }, scene);
    ash.position.y = 0.05; ash.material = std(scene, 'ashMat', { color: C3(30, 32, 38), emissive: C3(26, 27, 30), spec: 0 }); ash.parent = tray3d;
    const filterMat = std(scene, 'filter', { color: C3(215, 150, 70), spec: 0.1 });
    const paperMat = std(scene, 'paper', { color: C3(235, 230, 215), spec: 0.1 });
    const burntMat = std(scene, 'burnt', { color: C3(55, 50, 45), spec: 0 });
    function cig(len, lit) {
        const root = new BABYLON.TransformNode('cig', scene);
        const body = BABYLON.MeshBuilder.CreateCylinder('cigBody', { diameter: 0.034, height: len * 0.72, tessellation: 10 }, scene);
        body.rotation.z = Math.PI / 2; body.position.x = len * 0.14; body.material = paperMat; body.parent = root;
        const filt = BABYLON.MeshBuilder.CreateCylinder('cigFilter', { diameter: 0.035, height: len * 0.26, tessellation: 10 }, scene);
        filt.rotation.z = Math.PI / 2; filt.position.x = -len * 0.37; filt.material = filterMat; filt.parent = root;
        const tip = BABYLON.MeshBuilder.CreateCylinder('cigTip', { diameter: 0.034, height: 0.03, tessellation: 10 }, scene);
        tip.rotation.z = Math.PI / 2; tip.position.x = len * 0.5; tip.parent = root;
        tip.material = lit ? std(scene, 'ember', { color: C3(255, 120, 30), emissive: C3(255, 90, 20) }) : burntMat;
        return { root, tip };
    }
    [[0.06, 0.05, 0.6, 0.15], [-0.08, 0.04, -0.8, 0.13], [0.0, -0.08, 2.1, 0.15]].forEach(([x, z, r, l], i) => {
        const c = cig(l, false); c.root.parent = tray3d; c.root.position.set(x, 0.062, z); c.root.rotation.y = r;
    });
    const lit = cig(0.32, true);
    lit.root.parent = tray3d; lit.root.position.set(0.0, 0.125, 0.0); lit.root.rotation.set(0, -0.35, 0.2);
    tray3d.position.set(1.3, TABLE_Y, 1.1);
    // the ember's world position, for the smoke
    tray3d.computeWorldMatrix(true); lit.root.computeWorldMatrix(true);
    const ember = new BABYLON.TransformNode('emberPos', scene);
    ember.position = BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(0.16, 0, 0), lit.root.getWorldMatrix());

    // ---------- a soft pack of cigarettes by the ashtray
    const packCan = T.makeCanvas(128, 64), pctx = packCan.getContext('2d');
    pctx.fillStyle = '#b8321f'; pctx.fillRect(0, 0, 128, 64);
    pctx.fillStyle = '#f4e6bf'; pctx.fillRect(0, 20, 128, 24);
    pctx.fillStyle = '#2a170a'; pctx.font = 'bold 20px Georgia,serif'; pctx.textAlign = 'center'; pctx.fillText('SMOKY', 64, 38);
    const pack = BABYLON.MeshBuilder.CreateBox('pack', { width: 0.3, height: 0.1, depth: 0.5 }, scene);
    pack.position.set(0.76, TABLE_Y + 0.05, 1.4); pack.rotation.y = Math.PI / 2 - 0.2;
    pack.material = std(scene, 'packMat', { tex: T.toTexture(scene, packCan), spec: 0.2 });
    shadow.addShadowCaster(pack);

    return { glass, tray: tray3d, ember: ember, envMats, excluded: [glass, tray3d] };
}
