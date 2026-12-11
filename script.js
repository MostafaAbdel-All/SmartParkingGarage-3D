/**
 * ============================================================================
 * 3D Smart Parking Garage Simulation - Computer Graphics Project
 * Core Computer Graphics Concepts Implemented:
 * 1. Hierarchical Modeling (Scene Graph):
 *    - Vehicles have a Root Group with 4 child Wheel Meshes rotating around
 *      their local X-axis proportionally to linear velocity (v = ω * r).
 *    - Barrier Gates & CCTV Cameras use Pivot Groups for hierarchical rotation.
 * 2. Procedural Dynamic Textures (THREE.CanvasTexture):
 *    - Overhead LED Display Sign dynamically renders real-time slot availability.
 * 3. Waypoint Path Interpolation & Steering Orientation:
 *    - Smooth piecewise-linear path following with turn signals & reverse lights.
 * 4. Multi-Source Lighting & Real-Time Shadow Mapping:
 *    - Directional sunlight/moonlight, overhead garage lamps, dynamic guidance
 *      strips, and ultrasonic bay occupancy LED indicators.
 * ============================================================================
 */

let scene, camera, renderer, controls;
let ambientLight, hemiLight, dirLight;
const streetLamps = [];
const cctvCameras = [];

// Dynamic CanvasTexture LED Signboard state
let ledSignCanvas, ledSignCtx, ledSignTexture;

// Barrier Gate Pivot References & States
const gates = {
    entry: { pivot: null, angle: 0, manualOverride: false, manualOpen: false },
    exit: { pivot: null, angle: 0, manualOverride: false, manualOpen: false }
};

// Simulation Global State (Auto Traffic enabled by default)
const simState = {
    speed: 1.0,
    autoTraffic: true,
    autoTimer: 1.5,
    isNight: false,
    cameraPreset: 0,
    driverCamActive: false,
    carCounter: 0
};

// 6 Parking Slots Data Structure (3 on West side, 3 on East side)
const parkingSlots = [
    { id: 'A1', side: 'left',  x: -6.2, z:  2.5, bayYaw:  Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null },
    { id: 'B1', side: 'right', x:  6.2, z:  2.5, bayYaw: -Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null },
    { id: 'A2', side: 'left',  x: -6.2, z: -2.0, bayYaw:  Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null },
    { id: 'B2', side: 'right', x:  6.2, z: -2.0, bayYaw: -Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null },
    { id: 'A3', side: 'left',  x: -6.2, z: -6.5, bayYaw:  Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null },
    { id: 'B3', side: 'right', x:  6.2, z: -6.5, bayYaw: -Math.PI / 2, occupiedBy: null, ledMesh: null, guideMesh: null }
];

// Active vehicles currently in the scene
const activeCars = [];

// Car body color palette
const carColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x06b6d4, 0xf8fafc];

// Camera Presets for instant viewpoint switching
const cameraPresets = [
    { pos: [14, 15, 19], target: [0, 0.5, -1] },   // Isometric Overview
    { pos: [0, 26, 0.1], target: [0, 0, -1.5] },   // Top-Down Architectural Plan
    { pos: [-7, 4.5, 15], target: [0, 1.5, 6] }    // Entry Gate Close-up
];

/**
 * Logs a message to the on-screen System Event Log
 */
function logEvent(msg, colorClass = 'text-slate-300') {
    const logEl = document.getElementById('event-log');
    if (!logEl) return;
    const entry = document.createElement('div');
    entry.className = colorClass;
    entry.textContent = `> ${msg}`;
    logEl.prepend(entry);
    while (logEl.children.length > 25) {
        logEl.removeChild(logEl.lastChild);
    }
}

/**
 * Initializes Three.js Scene, PerspectiveCamera, WebGLRenderer, and OrbitControls
 */
function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.FogExp2(0x0f172a, 0.014);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
    camera.position.set(...cameraPresets[0].pos);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(...cameraPresets[0].target);
    controls.maxPolarAngle = Math.PI / 2 - 0.04;

    setupLighting();
    buildGarageEnvironment();
    setupUIEvents();
    updateSlotUI();

    // Spawn 2 initial cars immediately so the garage starts lively
    spawnEnteringCar();
    setTimeout(() => spawnEnteringCar(), 1800);

    window.addEventListener('resize', onWindowResize);
}

/**
 * Configures Day/Night Ambient, Hemisphere, and Directional Sunlight
 */
function setupLighting() {
    ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambientLight);

    hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.45);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    dirLight.position.set(16, 26, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 65;
    const d = 18;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    scene.add(dirLight);
}

/**
 * Helper to create a shadow-enabled mesh
 */
function createMesh(geo, mat, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

/**
 * Updates the Procedural Dynamic CanvasTexture on the Overhead LED Display Sign
 */
function updateLEDSignTexture() {
    if (!ledSignCtx || !ledSignTexture) return;
    const available = parkingSlots.filter(s => s.occupiedBy === null).length;
    const total = parkingSlots.length;

    ledSignCtx.fillStyle = '#060a12';
    ledSignCtx.fillRect(0, 0, ledSignCanvas.width, ledSignCanvas.height);

    ledSignCtx.strokeStyle = '#1e293b';
    ledSignCtx.lineWidth = 6;
    ledSignCtx.strokeRect(4, 4, ledSignCanvas.width - 8, ledSignCanvas.height - 8);

    ledSignCtx.font = 'bold 34px "JetBrains Mono", monospace';
    ledSignCtx.textAlign = 'center';
    ledSignCtx.textBaseline = 'middle';

    if (available > 0) {
        ledSignCtx.fillStyle = '#10b981';
        ledSignCtx.fillText(`SMART GARAGE  |  FREE: ${available}/${total}`, ledSignCanvas.width / 2, ledSignCanvas.height / 2);
    } else {
        ledSignCtx.fillStyle = '#ef4444';
        ledSignCtx.fillText(`SMART GARAGE  |  LOT FULL (0/${total})`, ledSignCanvas.width / 2, ledSignCanvas.height / 2);
    }

    ledSignTexture.needsUpdate = true;
}

/**
 * Builds the 3D Parking Garage Structure, Road Markings, Parking Bays, LEDs,
 * Dynamic Overhead Signboard, Hierarchical CCTV Cameras, and Barrier Gates
 */
function buildGarageEnvironment() {
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x0b1917, roughness: 0.9 });
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.85, metalness: 0.1 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 });
    const stopperMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 });
    const boothMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4, roughness: 0.1 });

    // Exterior ground plane
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), grassMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    // Garage Interior Asphalt Slab
    const garageFloor = new THREE.Mesh(new THREE.BoxGeometry(19, 0.2, 19), asphaltMat);
    garageFloor.position.set(0, -0.1, -1.0);
    garageFloor.receiveShadow = true;
    scene.add(garageFloor);

    // Access Road (Outside Entry/Exit Gates)
    const accessRoad = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.2, 22), asphaltMat);
    accessRoad.position.set(0, -0.1, 19.5);
    accessRoad.receiveShadow = true;
    scene.add(accessRoad);

    // Road Center Dashed Divider
    for (let z = 10; z <= 28; z += 3) {
        const dash = createMesh(new THREE.BoxGeometry(0.18, 0.02, 1.4), lineMat, 0, 0.01, z);
        scene.add(dash);
    }

    // Perimeter Concrete Walls
    const backWall = createMesh(new THREE.BoxGeometry(19.6, 2.2, 0.5), concreteMat, 0, 1.1, -10.5);
    const leftWall = createMesh(new THREE.BoxGeometry(0.5, 2.2, 19.5), concreteMat, -9.55, 1.1, -1.0);
    const rightWall = createMesh(new THREE.BoxGeometry(0.5, 2.2, 19.5), concreteMat, 9.55, 1.1, -1.0);
    const frontLeftWall = createMesh(new THREE.BoxGeometry(5.2, 2.2, 0.5), concreteMat, -7.1, 1.1, 8.5);
    const frontRightWall = createMesh(new THREE.BoxGeometry(5.2, 2.2, 0.5), concreteMat, 7.1, 1.1, 8.5);
    scene.add(backWall, leftWall, rightWall, frontLeftWall, frontRightWall);

    // Overhead Gantry Arch & Procedural Dynamic LED Display Board above Gate
    const leftPillar = createMesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), concreteMat, -4.6, 2.2, 8.5);
    const rightPillar = createMesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), concreteMat, 4.6, 2.2, 8.5);
    const signFrame = createMesh(new THREE.BoxGeometry(9.8, 1.15, 0.45), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6 }), 0, 4.1, 8.5);
    scene.add(leftPillar, rightPillar, signFrame);

    ledSignCanvas = document.createElement('canvas');
    ledSignCanvas.width = 768;
    ledSignCanvas.height = 96;
    ledSignCtx = ledSignCanvas.getContext('2d');
    ledSignTexture = new THREE.CanvasTexture(ledSignCanvas);
    updateLEDSignTexture();

    const signScreenMat = new THREE.MeshBasicMaterial({ map: ledSignTexture });
    const signScreen = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 0.92), signScreenMat);
    signScreen.position.set(0, 4.1, 8.74);
    scene.add(signScreen);

    // Central Security & Toll Booth between Entry (Left) and Exit (Right) lanes
    const booth = createMesh(new THREE.BoxGeometry(1.5, 2.3, 2.2), boothMat, 0, 1.15, 8.5);
    const boothRoof = createMesh(new THREE.BoxGeometry(1.9, 0.25, 2.6), concreteMat, 0, 2.4, 8.5);
    const boothWindow = createMesh(new THREE.BoxGeometry(1.56, 0.9, 1.6), glassMat, 0, 1.55, 8.5);
    scene.add(booth, boothRoof, boothWindow);

    // Build Hierarchical Entry & Exit Barrier Gates
    gates.entry.pivot = buildBarrierGate(-0.9, 8.5, -1); // Left Lane (Entry)
    gates.exit.pivot  = buildBarrierGate( 0.9, 8.5,  1); // Right Lane (Exit)

    // Build 6 Parking Bays with Painted Lines, Wheel Stoppers, Guidance Strips, and Occupancy LEDs
    parkingSlots.forEach(slot => {
        const lineTop = createMesh(new THREE.BoxGeometry(4.4, 0.02, 0.14), lineMat, slot.x, 0.01, slot.z - 1.55);
        const lineBot = createMesh(new THREE.BoxGeometry(4.4, 0.02, 0.14), lineMat, slot.x, 0.01, slot.z + 1.55);
        scene.add(lineTop, lineBot);

        const stopperX = slot.side === 'left' ? slot.x - 1.65 : slot.x + 1.65;
        const stopper = createMesh(new THREE.BoxGeometry(0.25, 0.16, 2.1), stopperMat, stopperX, 0.08, slot.z);
        scene.add(stopper);

        // Dynamic Path Guidance Strip on floor leading from driving lane into bay
        const guideX = slot.side === 'left' ? slot.x + 2.8 : slot.x - 2.8;
        const guideMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x38bdf8,
            emissiveIntensity: 0.0,
            transparent: true,
            opacity: 0.2
        });
        const guideStrip = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.025, 0.45), guideMat);
        guideStrip.position.set(guideX, 0.012, slot.z);
        scene.add(guideStrip);
        slot.guideMesh = guideStrip;

        // Overhead Ultrasonic Bay Sensor Pole & Dynamic Status LED
        const poleX = slot.side === 'left' ? slot.x - 2.3 : slot.x + 2.3;
        const pole = createMesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8), concreteMat, poleX, 1.4, slot.z);
        const armX = slot.side === 'left' ? poleX + 0.6 : poleX - 0.6;
        const arm = createMesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), concreteMat, armX, 2.75, slot.z);

        const ledMat = new THREE.MeshStandardMaterial({
            color: 0x10b981,
            emissive: 0x10b981,
            emissiveIntensity: 1.4
        });
        const ledSphere = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), ledMat);
        ledSphere.position.set(armX, 2.6, slot.z);
        scene.add(pole, arm, ledSphere);
        slot.ledMesh = ledSphere;
    });

    // Add 4 Corner Garage Street Lamps for Night Mode Lighting
    const lampPositions = [[-8.6, 7.6], [8.6, 7.6], [-8.6, -9.6], [8.6, -9.6]];
    lampPositions.forEach(([lx, lz]) => {
        const post = createMesh(new THREE.CylinderGeometry(0.09, 0.12, 4.6, 10), concreteMat, lx, 2.3, lz);
        const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.2 });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), bulbMat);
        bulb.position.set(lx, 4.7, lz);

        const pointLight = new THREE.PointLight(0xfef08a, 0, 18);
        pointLight.position.set(lx, 4.5, lz);
        scene.add(post, bulb, pointLight);
        streetLamps.push({ bulbMat, pointLight });
    });

    // Add 3 Hierarchical Panning CCTV Security Cameras
    buildCCTVCamera(-8.9, 3.2, -9.8, Math.PI / 4, 0);
    buildCCTVCamera( 8.9, 3.2, -9.8, -Math.PI / 4, 1.5);
    buildCCTVCamera(-0.85, 2.55, 9.4, Math.PI, 0.7);
}

/**
 * Builds a Hierarchical CCTV Camera with a rotating Pan Pivot and blinking Recording LED
 */
function buildCCTVCamera(x, y, z, baseYaw, phaseOffset) {
    const mount = createMesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x334155 }), x, y, z);
    scene.add(mount);

    const panPivot = new THREE.Group();
    panPivot.position.set(x, y - 0.12, z);
    scene.add(panPivot);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.3 });
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.1 });
    const recMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });

    const camBody = createMesh(new THREE.BoxGeometry(0.24, 0.22, 0.48), bodyMat, 0, -0.05, 0.16);
    camBody.rotation.x = 0.28;
    const lens = createMesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 12), lensMat, 0, -0.11, 0.42);
    lens.rotation.x = Math.PI / 2 + 0.28;
    const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), recMat);
    recLed.position.set(0.08, 0.04, 0.38);
    recLed.rotation.x = 0.28;

    panPivot.add(camBody, lens, recLed);
    cctvCameras.push({ pivot: panPivot, baseYaw, phaseOffset, recMat });
}

/**
 * Builds a Barrier Gate using a Pivot Group at the hinge point so rotating around Z
 * lifts the striped gate arm cleanly by 90 degrees.
 */
function buildBarrierGate(x, z, direction) {
    const housingMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 });

    const housing = createMesh(new THREE.BoxGeometry(0.45, 1.15, 0.45), housingMat, x, 0.575, z);
    scene.add(housing);

    const armPivot = new THREE.Group();
    armPivot.position.set(x, 0.95, z);
    scene.add(armPivot);

    const segments = 6;
    const segLen = 0.52;
    for (let i = 0; i < segments; i++) {
        const mat = i % 2 === 0 ? redMat : whiteMat;
        const offsetX = direction * (0.25 + i * segLen + segLen / 2);
        const seg = createMesh(new THREE.BoxGeometry(segLen, 0.1, 0.1), mat, offsetX, 0, 0);
        armPivot.add(seg);
    }

    return armPivot;
}

/**
 * Creates a 3D Hierarchical Car Model with rotating child Wheel Meshes,
 * Headlights, Brake Lights, Turn Signals, and Reverse Lights.
 */
function createCarMesh(colorHex) {
    const carRoot = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.45, roughness: 0.25 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.15 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.2 });

    const headLightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef08a, emissiveIntensity: 1.5 });
    const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.4 });
    const leftSignalMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xf59e0b, emissiveIntensity: 0.0 });
    const rightSignalMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xf59e0b, emissiveIntensity: 0.0 });
    const reverseLightMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffffff, emissiveIntensity: 0.0 });

    // Lower Chassis & Upper Cabin
    const chassis = createMesh(new THREE.BoxGeometry(1.75, 0.58, 3.1), bodyMat, 0, 0.52, 0);
    const cabin = createMesh(new THREE.BoxGeometry(1.45, 0.52, 1.65), cabinMat, 0, 1.02, -0.15);
    carRoot.add(chassis, cabin);

    // Front Headlights & Turn Signals (+Z is front of car)
    const hlLeft = createMesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), headLightMat, -0.55, 0.56, 1.56);
    const hlRight = createMesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), headLightMat, 0.55, 0.56, 1.56);
    const sigFL = createMesh(new THREE.BoxGeometry(0.16, 0.12, 0.07), leftSignalMat, -0.78, 0.56, 1.56);
    const sigFR = createMesh(new THREE.BoxGeometry(0.16, 0.12, 0.07), rightSignalMat, 0.78, 0.56, 1.56);

    // Rear Brake Lights, Turn Signals & Reverse Lights (-Z is rear of car)
    const blLeft = createMesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), brakeLightMat, -0.52, 0.56, -1.56);
    const blRight = createMesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), brakeLightMat, 0.52, 0.56, -1.56);
    const sigRL = createMesh(new THREE.BoxGeometry(0.16, 0.12, 0.07), leftSignalMat, -0.78, 0.56, -1.56);
    const sigRR = createMesh(new THREE.BoxGeometry(0.16, 0.12, 0.07), rightSignalMat, 0.78, 0.56, -1.56);
    const revL = createMesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), reverseLightMat, -0.28, 0.56, -1.56);
    const revR = createMesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), reverseLightMat, 0.28, 0.56, -1.56);

    carRoot.add(hlLeft, hlRight, sigFL, sigFR, blLeft, blRight, sigRL, sigRR, revL, revR);

    // 4 Hierarchical Wheels (each rotates around its local X-axis during motion)
    const wheels = [];
    const wheelOffsets = [
        [-0.88, 0.34,  0.95], // Front-Left
        [ 0.88, 0.34,  0.95], // Front-Right
        [-0.88, 0.34, -0.95], // Rear-Left
        [ 0.88, 0.34, -0.95]  // Rear-Right
    ];

    wheelOffsets.forEach(([wx, wy, wz]) => {
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(wx, wy, wz);

        const tire = createMesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18), wheelMat);
        tire.rotation.z = Math.PI / 2;
        const hub = createMesh(new THREE.CylinderGeometry(0.18, 0.18, 0.25, 12), hubMat);
        hub.rotation.z = Math.PI / 2;

        wheelGroup.add(tire, hub);
        carRoot.add(wheelGroup);
        wheels.push(wheelGroup);
    });

    return {
        mesh: carRoot,
        wheels,
        brakeLightMat,
        leftSignalMat,
        rightSignalMat,
        reverseLightMat
    };
}

/**
 * Updates Ultrasonic Bay LED color & Dynamic Floor Guidance Strip
 */
function updateSlotVisuals(slot, stateMode = 'free') {
    if (slot.ledMesh) {
        const color = stateMode === 'occupied' ? 0xef4444 : (stateMode === 'reserved' ? 0xf59e0b : 0x10b981);
        slot.ledMesh.material.color.setHex(color);
        slot.ledMesh.material.emissive.setHex(color);
    }
    if (slot.guideMesh) {
        if (stateMode === 'reserved') {
            slot.guideMesh.material.emissiveIntensity = 1.6;
            slot.guideMesh.material.opacity = 0.85;
        } else {
            slot.guideMesh.material.emissiveIntensity = 0.0;
            slot.guideMesh.material.opacity = 0.18;
        }
    }
}

/**
 * Spawns a new car outside the Entry Gate and assigns an available parking bay
 */
function spawnEnteringCar(preferredSlotId = null) {
    let targetSlot = null;
    if (preferredSlotId) {
        targetSlot = parkingSlots.find(s => s.id === preferredSlotId && s.occupiedBy === null);
    } else {
        const freeSlots = parkingSlots.filter(s => s.occupiedBy === null);
        if (freeSlots.length > 0) {
            targetSlot = freeSlots[Math.floor(Math.random() * freeSlots.length)];
        }
    }

    if (!targetSlot) {
        logEvent('Garage FULL! Cannot admit new vehicle.', 'text-rose-400');
        return;
    }

    // Prevent overlapping spawns near the entry road
    const entryBlocked = activeCars.some(c => c.state !== 'parked' && c.mesh.position.z > 13.5 && c.mesh.position.x < 0);
    if (entryBlocked) return;

    simState.carCounter++;
    const carId = `CAR-${String(simState.carCounter).padStart(2, '0')}`;
    const color = carColors[(simState.carCounter - 1) % carColors.length];
    const carObj = createCarMesh(color);

    // Start outside entry road facing North (-Z)
    carObj.mesh.position.set(-2.1, 0, 26);
    carObj.mesh.rotation.y = Math.PI;
    scene.add(carObj.mesh);

    targetSlot.occupiedBy = carId;
    updateSlotVisuals(targetSlot, 'reserved');

    // Waypoints: Stop clearly BEFORE Entry Gate (z = 11.8) -> Central Aisle -> Bay Turn-in -> Park
    const waypoints = [
        { x: -2.1, z: 11.8, waitGate: 'entry' },
        { x: -2.1, z: 5.5 },
        { x:  0.0, z: 4.5 },
        { x:  0.0, z: targetSlot.z, signal: targetSlot.side },
        { x: targetSlot.x, z: targetSlot.z, finalYaw: targetSlot.bayYaw, signal: targetSlot.side }
    ];

    activeCars.push({
        id: carId,
        ...carObj,
        state: 'entering',
        slot: targetSlot,
        waypoints,
        wpIndex: 0,
        parkTimer: 0,
        autoStayDuration: 8 + Math.random() * 8
    });

    logEvent(`${carId} approaching Entry Gate -> Slot ${targetSlot.id}`, 'text-emerald-300');
    updateSlotUI();
}

/**
 * Dispatches a parked car (either specified by slotId or randomly selected) to exit the garage
 */
function dispatchCarExit(slotId = null) {
    let car = null;
    if (slotId) {
        car = activeCars.find(c => c.slot && c.slot.id === slotId && c.state === 'parked');
    } else {
        const parkedCars = activeCars.filter(c => c.state === 'parked');
        if (parkedCars.length > 0) {
            car = parkedCars[Math.floor(Math.random() * parkedCars.length)];
        }
    }

    if (!car) return;

    const freedSlot = car.slot;
    freedSlot.occupiedBy = null;
    updateSlotVisuals(freedSlot, 'free');

    // Exit Waypoints: Back out into aisle -> Stop clearly BEFORE Exit Gate (z = 5.5) -> Exit Road
    car.state = 'exiting';
    car.wpIndex = 0;
    car.waypoints = [
        { x: 0.0, z: freedSlot.z, reverse: true },
        { x: 0.0, z: 3.5 },
        { x: 2.1, z: 5.5, waitGate: 'exit' },
        { x: 2.1, z: 27.0 }
    ];

    logEvent(`${car.id} leaving Slot ${freedSlot.id} -> Exit Gate`, 'text-amber-300');
    updateSlotUI();
}

/**
 * Updates Barrier Gate Arm Pivot Rotations (smooth 0° to 90° lift when car approaches or manually opened)
 */
function updateGates(delta) {
    const entryCarNear = activeCars.some(c =>
        c.state === 'entering' && c.mesh.position.x < 0 && c.mesh.position.z > 5.0 && c.mesh.position.z < 13.8
    );
    const exitCarNear = activeCars.some(c =>
        c.state === 'exiting' && c.mesh.position.x > 0 && c.mesh.position.z > 3.2 && c.mesh.position.z < 11.5
    );

    const shouldEntryOpen = gates.entry.manualOverride ? gates.entry.manualOpen : entryCarNear;
    const shouldExitOpen  = gates.exit.manualOverride  ? gates.exit.manualOpen  : exitCarNear;

    const targetEntryAngle = shouldEntryOpen ? -Math.PI / 2.1 : 0;
    const targetExitAngle  = shouldExitOpen  ?  Math.PI / 2.1 : 0;

    gates.entry.angle += (targetEntryAngle - gates.entry.angle) * Math.min(1, delta * 6);
    gates.exit.angle  += (targetExitAngle  - gates.exit.angle)  * Math.min(1, delta * 6);

    if (gates.entry.pivot) gates.entry.pivot.rotation.z = gates.entry.angle;
    if (gates.exit.pivot)  gates.exit.pivot.rotation.z  = gates.exit.angle;
}

/**
 * Updates all active cars along their waypoints, animates wheel rotation, turn signals,
 * reverse lights, and removes exited cars.
 */
function updateCars(delta, elapsedTime) {
    const moveSpeed = 5.4 * simState.speed;
    const wheelRadius = 0.34;
    const blinkOn = Math.sin(elapsedTime * 12) > 0;

    for (let i = activeCars.length - 1; i >= 0; i--) {
        const car = activeCars[i];

        // Reset dynamic signal & reverse lights each frame
        car.leftSignalMat.emissiveIntensity = 0;
        car.rightSignalMat.emissiveIntensity = 0;
        car.reverseLightMat.emissiveIntensity = 0;

        if (car.state === 'parked') {
            car.brakeLightMat.emissiveIntensity = 0.3;
            if (simState.autoTraffic) {
                car.parkTimer += delta * simState.speed;
                if (car.parkTimer >= car.autoStayDuration) {
                    dispatchCarExit(car.slot.id);
                }
            }
            continue;
        }

        const wp = car.waypoints[car.wpIndex];
        if (!wp) continue;

        // Activate turn signal if waypoint specifies turning into a bay
        if (wp.signal === 'left' && blinkOn) {
            car.leftSignalMat.emissiveIntensity = 2.2;
        } else if (wp.signal === 'right' && blinkOn) {
            car.rightSignalMat.emissiveIntensity = 2.2;
        }

        const dx = wp.x - car.mesh.position.x;
        const dz = wp.z - car.mesh.position.z;
        const dist = Math.hypot(dx, dz);

        // Check if car must wait at a closed/locked barrier gate
        let waitingAtGate = false;
        if (wp.waitGate === 'entry' && dist < 0.6 && Math.abs(gates.entry.angle) < 1.15) {
            waitingAtGate = true;
        }
        if (wp.waitGate === 'exit' && dist < 0.6 && Math.abs(gates.exit.angle) < 1.15) {
            waitingAtGate = true;
        }

        if (waitingAtGate) {
            car.brakeLightMat.emissiveIntensity = 2.2;
            continue;
        }

        car.brakeLightMat.emissiveIntensity = 0.4;

        if (dist > 0.14) {
            const step = Math.min(dist, moveSpeed * delta);
            car.mesh.position.x += (dx / dist) * step;
            car.mesh.position.z += (dz / dist) * step;

            // Orient vehicle heading toward movement vector (or reverse vector when backing out)
            let targetYaw = Math.atan2(dx, dz);
            if (wp.reverse) {
                targetYaw = Math.atan2(-dx, -dz);
                car.reverseLightMat.emissiveIntensity = 2.0;
            }

            // Shortest-angle angular interpolation
            let diff = targetYaw - car.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            car.mesh.rotation.y += diff * Math.min(1, delta * 8);

            // Hierarchical Wheel Rotation: θ = Δs / r
            const wheelSpin = (step / wheelRadius) * (wp.reverse ? -1 : 1);
            car.wheels.forEach(w => w.rotation.x += wheelSpin);
        } else {
            car.mesh.position.x = wp.x;
            car.mesh.position.z = wp.z;
            car.wpIndex++;

            // Reached final waypoint
            if (car.wpIndex >= car.waypoints.length) {
                if (car.state === 'entering') {
                    car.state = 'parked';
                    car.mesh.rotation.y = wp.finalYaw;
                    updateSlotVisuals(car.slot, 'occupied');
                    logEvent(`${car.id} parked cleanly in Slot ${car.slot.id}.`, 'text-sky-300');
                    updateSlotUI();
                } else if (car.state === 'exiting') {
                    scene.remove(car.mesh);
                    activeCars.splice(i, 1);
                    logEvent(`${car.id} exited the garage.`, 'text-slate-400');
                    updateSlotUI();
                }
            }
        }
    }
}

/**
 * Updates Hierarchical CCTV Camera Panning & Blinking Recording LEDs
 */
function updateCCTVCameras(elapsedTime) {
    const recBlink = Math.sin(elapsedTime * 5) > 0 ? 1.8 : 0.15;
    cctvCameras.forEach(cam => {
        cam.pivot.rotation.y = cam.baseYaw + Math.sin(elapsedTime * 0.8 + cam.phaseOffset) * 0.55;
        cam.recMat.emissiveIntensity = recBlink;
    });
}

/**
 * Updates Driver First-Person View camera inside the most recent active moving car
 */
function updateDriverCamera() {
    if (!simState.driverCamActive) return;

    const movingCars = activeCars.filter(c => c.state !== 'parked');
    const targetCar = movingCars.length > 0 ? movingCars[movingCars.length - 1] : activeCars[0];

    if (!targetCar) {
        toggleDriverCamera(false);
        return;
    }

    const carPos = targetCar.mesh.position;
    const yaw = targetCar.mesh.rotation.y;
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);

    // Position camera at driver's windshield eye level
    camera.position.set(
        carPos.x + forwardX * 0.35,
        carPos.y + 1.18,
        carPos.z + forwardZ * 0.35
    );
    controls.target.set(
        carPos.x + forwardX * 8.0,
        carPos.y + 0.9,
        carPos.z + forwardZ * 8.0
    );
}

/**
 * Toggles First-Person Driver Camera Mode
 */
function toggleDriverCamera(forceState = null) {
    simState.driverCamActive = forceState !== null ? forceState : !simState.driverCamActive;
    const btn = document.getElementById('btn-driver-cam');

    if (simState.driverCamActive) {
        if (activeCars.length === 0) {
            spawnEnteringCar();
        }
        btn.classList.add('ring-2', 'ring-white', 'bg-indigo-500');
        logEvent('Switched to Driver First-Person Camera.', 'text-indigo-300');
    } else {
        btn.classList.remove('ring-2', 'ring-white', 'bg-indigo-500');
        const preset = cameraPresets[simState.cameraPreset];
        camera.position.set(...preset.pos);
        controls.target.set(...preset.target);
        logEvent('Returned to Orbit Camera View.', 'text-slate-300');
    }
}

/**
 * Updates the Right-Side Parking Bay Cards, Telemetry Counters, and Overhead LED Signboard
 */
function updateSlotUI() {
    const grid = document.getElementById('slots-grid');
    grid.innerHTML = '';

    let occupiedCount = 0;
    parkingSlots.forEach(slot => {
        const isOccupied = slot.occupiedBy !== null;
        if (isOccupied) occupiedCount++;

        const btn = document.createElement('button');
        btn.className = isOccupied
            ? 'flex items-center justify-between bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 rounded-lg px-2.5 py-2 text-left transition'
            : 'flex items-center justify-between bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-700/50 rounded-lg px-2.5 py-2 text-left transition';

        btn.innerHTML = `
            <span class="font-bold text-xs mono ${isOccupied ? 'text-rose-300' : 'text-emerald-300'}">${slot.id}</span>
            <span class="text-[11px] mono ${isOccupied ? 'text-rose-200' : 'text-slate-400'}">${isOccupied ? slot.occupiedBy + ' (Exit)' : 'Free'}</span>
        `;

        btn.onclick = () => {
            if (isOccupied) {
                dispatchCarExit(slot.id);
            } else {
                spawnEnteringCar(slot.id);
            }
        };
        grid.appendChild(btn);
    });

    const availableCount = parkingSlots.length - occupiedCount;
    const queueCount = activeCars.filter(c => c.state !== 'parked').length;

    document.getElementById('stat-available').textContent = `${availableCount} / ${parkingSlots.length}`;
    document.getElementById('stat-occupied').textContent  = `${occupiedCount} / ${parkingSlots.length}`;
    document.getElementById('stat-queue').textContent     = `${queueCount}`;

    updateLEDSignTexture();
}

/**
 * Toggles between Day Mode and Night Mode lighting
 */
function toggleDayNight() {
    simState.isNight = !simState.isNight;
    const btn = document.getElementById('btn-day-night');

    if (simState.isNight) {
        scene.background.setHex(0x04070d);
        scene.fog.color.setHex(0x04070d);
        ambientLight.intensity = 0.16;
        hemiLight.intensity = 0.14;
        dirLight.intensity = 0.18;
        dirLight.color.setHex(0x93c5fd);
        streetLamps.forEach(l => {
            l.bulbMat.emissiveIntensity = 2.2;
            l.pointLight.intensity = 1.4;
        });
        btn.textContent = '☀️ Day Mode';
        logEvent('Switched to Night Lighting Mode.', 'text-purple-300');
    } else {
        scene.background.setHex(0x0f172a);
        scene.fog.color.setHex(0x0f172a);
        ambientLight.intensity = 0.55;
        hemiLight.intensity = 0.45;
        dirLight.intensity = 1.0;
        dirLight.color.setHex(0xfffbeb);
        streetLamps.forEach(l => {
            l.bulbMat.emissiveIntensity = 0.2;
            l.pointLight.intensity = 0;
        });
        btn.textContent = '🌙 Night Mode';
        logEvent('Switched to Day Lighting Mode.', 'text-sky-300');
    }
}

/**
 * Cycles through the 3 Camera Presets
 */
function cycleCameraPreset() {
    if (simState.driverCamActive) toggleDriverCamera(false);
    simState.cameraPreset = (simState.cameraPreset + 1) % cameraPresets.length;
    const preset = cameraPresets[simState.cameraPreset];
    camera.position.set(...preset.pos);
    controls.target.set(...preset.target);
}

/**
 * Cycles Barrier Gate manual control mode: AUTO -> OPEN -> LOCKED
 */
function cycleGateMode(gateKey, labelId) {
    const gate = gates[gateKey];
    const lbl = document.getElementById(labelId);
    if (!gate.manualOverride) {
        gate.manualOverride = true;
        gate.manualOpen = true;
        lbl.textContent = 'OPEN';
    } else if (gate.manualOpen) {
        gate.manualOpen = false;
        lbl.textContent = 'LOCKED';
    } else {
        gate.manualOverride = false;
        lbl.textContent = 'AUTO';
    }
}

/**
 * Binds UI buttons, sliders, and keyboard shortcuts
 */
function setupUIEvents() {
    document.getElementById('btn-spawn-car').addEventListener('click', () => spawnEnteringCar());
    document.getElementById('btn-exit-random').addEventListener('click', () => dispatchCarExit());
    document.getElementById('btn-day-night').addEventListener('click', toggleDayNight);
    document.getElementById('btn-camera-view').addEventListener('click', cycleCameraPreset);
    document.getElementById('btn-driver-cam').addEventListener('click', () => toggleDriverCamera());

    const autoBtn = document.getElementById('btn-auto-traffic');
    autoBtn.addEventListener('click', () => {
        simState.autoTraffic = !simState.autoTraffic;
        simState.autoTimer = 0;
        autoBtn.classList.toggle('ring-2', simState.autoTraffic);
        autoBtn.classList.toggle('ring-sky-400', simState.autoTraffic);
        logEvent(`Automated Traffic ${simState.autoTraffic ? 'ENABLED' : 'PAUSED'}.`, 'text-sky-300');
    });

    document.getElementById('btn-entry-gate').addEventListener('click', () => cycleGateMode('entry', 'lbl-entry-gate'));
    document.getElementById('btn-exit-gate').addEventListener('click', () => cycleGateMode('exit', 'lbl-exit-gate'));

    document.getElementById('sim-speed').addEventListener('input', (e) => {
        simState.speed = parseFloat(e.target.value);
        document.getElementById('val-sim-speed').textContent = `${simState.speed.toFixed(1)}x`;
    });

    // Mobile responsive panel toggle
    const panel = document.getElementById('control-panel');
    let panelOpen = true;
    document.getElementById('toggle-panel-btn').addEventListener('click', () => {
        panelOpen = !panelOpen;
        panel.style.transform = panelOpen ? 'translateY(0)' : 'translateY(120%)';
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
        if (e.key === 'n' || e.key === 'N') spawnEnteringCar();
        if (e.key === 'e' || e.key === 'E') dispatchCarExit();
        if (e.key === 'a' || e.key === 'A') document.getElementById('btn-auto-traffic').click();
        if (e.key === 'd' || e.key === 'D') toggleDriverCamera();
        if (e.key === 'l' || e.key === 'L') toggleDayNight();
        if (e.key === 'c' || e.key === 'C') cycleCameraPreset();
    });
}

/**
 * Handles responsive viewport resize
 */
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// Main Real-Time Animation Loop
const clock = new THREE.Clock();
function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsedTime = clock.getElapsedTime();

    // Automated continuous traffic spawner
    if (simState.autoTraffic) {
        simState.autoTimer += delta * simState.speed;
        if (simState.autoTimer >= 3.2) {
            simState.autoTimer = 0;
            const freeCount = parkingSlots.filter(s => s.occupiedBy === null).length;
            if (freeCount > 0) {
                spawnEnteringCar();
            }
        }
    }

    updateGates(delta);
    updateCars(delta, elapsedTime);
    updateCCTVCameras(elapsedTime);
    updateDriverCamera();

    controls.update();
    renderer.render(scene, camera);
}

window.onload = function () {
    initScene();
    animate();
};