// Three.js 3D Room Setup
let scene, camera, renderer, room;
let animationId;
let composer, bloomPass;
let mouseX = 0,
  mouseY = 0;
let isMouseDown = false;
let targetRotationX = 0,
  targetRotationY = 0;
let rotationX = 0,
  rotationY = 0;
let cameraDistance = 5;
let targetCameraDistance = 13; // reset to full-room view
let cameraAngleX = 0;
let cameraAngleY = 0;
let targetCameraAngleX = 0;
let targetCameraAngleY = 0;

// Mobile touch controls
let isTouching = false;
let lastTouchX = 0;
let lastTouchY = 0;
let touchStartX = 0;
let touchStartY = 0;
let touchStartAngleX = 0;
let touchStartAngleY = 0;
let initialDistance = 0;
let initialCameraDistance = 0;

// Asset loaders
let objLoader, gltfLoader, fbxLoader;
let loadedAssets = {};

// Desktop hover state for 3D menu items
let hoveredMenuMesh = null;
const MENU_HOVER_SCALE_DESKTOP = 1.08;
// Clickable room objects: object name -> section + label + camera preset
const ROOM_HOTSPOTS = {
  bed:    { section: "about",      label: "about me",        angleY: 0.55, angleX: 0.35, distance: 10.5 },
  laptop: { section: "projects",   label: "projects",        angleY: 0.15, angleX: 0.32, distance: 9.5 },
  desk:   { section: "experience", label: "work experience", angleY: 0.2,  angleX: 0.38, distance: 10.5 },
  chair:  { section: "experience", label: "work experience", angleY: 0.2,  angleX: 0.38, distance: 10.5 },
  books:  { section: "education",  label: "education",       angleY: 0.15, angleX: 0.3,  distance: 9.5 },
  cake:   { url: "https://www.instagram.com/3405eats/", label: "my eats/baking", angleY: 0.75, angleX: 0.35, distance: 10.5 },
};
let roomHotspotProxies = [];
let hoveredHotspot = null;
let hotspotOutline = null;
let hotspotLabelEl = null;
let mouseDownX = 0, mouseDownY = 0, mouseDownTime = 0;
let animateFrame = 0;

// 3D Menu system for mobile
let mobile3DMenu = null;
let isMobile3DMenuActive = false;
let mobileMenuButtons = [];
let mobileMenuGroup = null;
let mirroredMenuGroup = null;
const coarsePointerQuery =
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(hover: none) and (pointer: coarse)")
    : null;

// Small screens (and touch tablets) use the HTML bottom-sheet menu
// instead of the 3D side titles, which clip / overlap the room there.
// Must match the .mobile-menu media query in styles.css.
function isMobileMenuLayout() {
  return (
    window.innerWidth <= 768 ||
    (window.innerWidth <= 1024 && coarsePointerQuery && coarsePointerQuery.matches)
  );
}

function update3DMenuVisibility() {
  const show = !isMobileMenuLayout();
  if (mobileMenuGroup) mobileMenuGroup.visible = show;
  if (mirroredMenuGroup) mirroredMenuGroup.visible = show;
  return show;
}

// Global saturation boost factor for all materials (1.0 = no change)
const SATURATION_BOOST = 1.8; // Stronger saturation boost

// Mobile detection - temporarily show 3D menu on desktop for testing
function isMobileScreen() {
  return (
    window.innerWidth <= 480 ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    )
  );
}

// Utility: boost an THREE.Color's saturation in HSL space
function boostColorSaturation(color, factor) {
  if (!color || typeof color.getHSL !== "function") return;
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  hsl.s = Math.min(1, hsl.s * factor);
  color.setHSL(hsl.h, hsl.s, hsl.l);
}

// Utility: apply saturation boost to a material (supports arrays)
function boostMaterialSaturation(material, factor) {
  if (!material) return;
  if (Array.isArray(material)) {
    material.forEach((m) => boostMaterialSaturation(m, factor));
    return;
  }
  if (material.color) {
    boostColorSaturation(material.color, factor);
    material.needsUpdate = true;
  }
}

// Utility: traverse a group/object and boost saturation on all mesh materials
function boostSaturationOnGroup(object3D, factor = SATURATION_BOOST) {
  if (!object3D || !object3D.traverse) return;
  object3D.traverse((child) => {
    if (child.isMesh && child.material) {
      boostMaterialSaturation(child.material, factor);
    }
  });
}

// Utility: gently increase brightness on all mesh materials in a group
function increaseBrightnessOnGroup(object3D, factor = 1.15) {
  if (!object3D || !object3D.traverse) return;
  object3D.traverse((child) => {
    if (child.isMesh && child.material) {
      const apply = (mat) => {
        if (mat && mat.color) {
          mat.color.multiplyScalar(factor);
          mat.needsUpdate = true;
        }
      };
      if (Array.isArray(child.material)) {
        child.material.forEach(apply);
      } else {
        apply(child.material);
      }
    }
  });
}

// WebGL / loading fallback: if the room can't run, show the normal
// page with links (#fallback-page) instead of a stuck loading screen.
let fallbackPageShown = false;
function isWebGLAvailable() {
  try {
    const probe = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (probe.getContext("webgl2") ||
        probe.getContext("webgl") ||
        probe.getContext("experimental-webgl"))
    );
  } catch (e) {
    return false;
  }
}

function showFallbackPage(reason) {
  if (fallbackPageShown) return;
  fallbackPageShown = true;
  console.warn("Showing fallback page:", reason || "3D room unavailable");
  if (typeof window.__showFallbackPage === "function") {
    window.__showFallbackPage();
  } else {
    document.body.classList.add("no-webgl");
    document.body.classList.remove("loading");
    const page = document.getElementById("fallback-page");
    if (page) page.hidden = false;
    const loadingScreen = document.getElementById("loading-screen");
    if (loadingScreen && loadingScreen.parentNode) {
      loadingScreen.parentNode.removeChild(loadingScreen);
    }
  }
  enableBodyScroll();
}

// Initialize the 3D scene
function init3D() {
  const canvas = document.getElementById("room-canvas");

  // Check if canvas exists and Three.js is loaded
  if (!canvas) {
    console.error("Canvas element not found!");
    showFallbackPage("canvas missing");
    return;
  }

  if (typeof THREE === "undefined") {
    console.error("Three.js not loaded!");
    showFallbackPage("Three.js failed to load");
    return;
  }

  if (!isWebGLAvailable()) {
    showFallbackPage("WebGL not available");
    return;
  }

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    showFallbackPage("WebGL context lost");
  });

  console.log("Initializing 3D scene...");

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf2ead9); // warm daylight backdrop

  // Camera
  camera = new THREE.PerspectiveCamera(
    isMobileMenuLayout() ? 82 : 75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  // Set initial camera position for diagonal corner view
  cameraAngleX = 0.4; // Higher up and angled down more
  cameraAngleY = 0.1; // Camera physically moved more to the right
  targetCameraAngleX = 0.4;
  targetCameraAngleY = 0.4; // But angled more to the left
  // Narrow screens crop the room at the desktop distance; pull back
  // a little there (15 is the existing zoom-out limit).
  cameraDistance = isMobileMenuLayout() ? 16.4 : 13;
  targetCameraDistance = cameraDistance;

  updateCameraPosition();

  // Renderer (throws when WebGL is missing/blocked)
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  } catch (e) {
    console.error("WebGL renderer failed:", e);
    showFallbackPage("WebGL renderer failed");
    return;
  }
  // Cap pixel ratio: full retina/mobile DPR renders several times the
  // pixels for little visible gain and is the main source of lag.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Ensure correct color space and brighter, filmic tonemapping
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.physicallyCorrectLights = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Mirror reflection materials clip everything above the floor underside
  renderer.localClippingEnabled = true;

  // Setup bloom postprocessing for glow effects
  setupBloomEffect();

  // Lighting
  // Daylight rig: soft sky fill + warm sun raking in through the
  // left window + a gentle bounce so shadow sides stay readable.
  const hemiLight = new THREE.HemisphereLight(0xfff6e8, 0xb99f83, 0.5);
  scene.add(hemiLight);
  const ambientLight = new THREE.AmbientLight(0xf7ecd8, 0.22);
  scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0xffe3b8, 1.05);
  directionalLight.position.set(-9, 7, -1.5); // outside the window
  directionalLight.target.position.set(1.5, -2, -0.5);
  scene.add(directionalLight.target);
  directionalLight.castShadow = true;
  directionalLight.shadow.mapSize.width = 2048;
  directionalLight.shadow.mapSize.height = 2048;
  scene.add(directionalLight);

  // Create basic room structure first
  createBasicRoom();
  animate();
  // Room is running: cancel the inline loading watchdog in index.html.
  window.__roomStarted = true;
  addMouseControls();

  // Wait for loaders to be available, then load assets
  waitForLoadersAndLoadAssets();

  // Hide loading screen after critical assets are loaded
  setTimeout(() => {
    hideLoadingScreen();
  }, 1500);
}

// Hide loading screen when 3D scene is ready
function hideLoadingScreen() {
  const loadingScreen = document.getElementById("loading-screen");
  if (loadingScreen) {
    // Hide loading screen much faster since we're loading progressively
    setTimeout(() => {
      loadingScreen.classList.add("hidden");
      // Remove loading class and re-enable scrolling when loading screen is hidden
      document.body.classList.remove("loading");
      enableBodyScroll();
      // Remove from DOM after fade out
      setTimeout(() => {
        if (loadingScreen.parentNode) {
          loadingScreen.parentNode.removeChild(loadingScreen);
        }
      }, 500);
    }, 2000); // Reduced from 5 seconds to 2 seconds
  }
}

// Update camera position using spherical coordinates
function updateCameraPosition() {
  const x = cameraDistance * Math.sin(cameraAngleY) * Math.cos(cameraAngleX);
  const y = cameraDistance * Math.sin(cameraAngleX);
  const z = cameraDistance * Math.cos(cameraAngleY) * Math.cos(cameraAngleX);

  camera.position.set(x, y, z);
  // On mobile, aim slightly below the room so it sits higher in the
  // frame and clears the HTML bottom-sheet menu.
  camera.lookAt(0, isMobileMenuLayout() ? -0.75 : 0, 0);
}

// Initialize asset loaders
function initLoaders() {
  if (typeof THREE.OBJLoader !== "undefined") {
    objLoader = new THREE.OBJLoader();
  }
  if (typeof THREE.GLTFLoader !== "undefined") {
    gltfLoader = new THREE.GLTFLoader();
  }
  if (typeof THREE.FBXLoader !== "undefined") {
    fbxLoader = new THREE.FBXLoader();
  }
}

// Wait for loaders to be available and then load assets
function waitForLoadersAndLoadAssets() {
  const checkLoaders = () => {
    // Check if GLTFLoader is available (most important for our assets)
    if (typeof THREE.GLTFLoader !== "undefined") {
      console.log("GLTF Loader is now available, initializing loaders...");
      initLoaders();

      // Load assets progressively and update room as they load
      loadAssets().then(() => {
        // Update room with newly loaded assets
        updateRoomWithNewAssets();
      });
    } else {
      console.log("Waiting for GLTF Loader to be available...");
      setTimeout(checkLoaders, 100); // Check again in 100ms
    }
  };

  checkLoaders();
}

// Progress tracking
let totalAssets = 0;
let loadedAssetsCount = 0;

function updateProgress() {
  const progressFill = document.getElementById("progress-fill");
  const progressText = document.getElementById("progress-text");

  if (progressFill && progressText) {
    const percentage = Math.round((loadedAssetsCount / totalAssets) * 100);
    progressFill.style.width = `${percentage}%`;
    progressText.textContent = `${percentage}%`;
  }
}

// Load critical 3D assets first, then load others progressively
async function loadAssets() {
  console.log("Loading 3D assets progressively...");

  // Critical assets that are immediately visible
  const criticalAssets = [
    {
      name: "table",
      path: "asset_glb/table.glb",
      type: "gltf",
      priority: "high",
    },
    {
      name: "laptop",
      path: "asset_glb/laptop.glb",
      type: "gltf",
      priority: "high",
    },
    {
      name: "chair",
      path: "asset_glb/chairDesk.glb",
      type: "gltf",
      priority: "high",
    },
  ];

  // Secondary assets that can load after critical ones
  const secondaryAssets = [
    {
      name: "table2",
      path: "asset_glb/table.glb",
      type: "gltf",
      priority: "medium",
    },
    {
      name: "lamp",
      path: "asset_glb/lampRoundTable.glb",
      type: "gltf",
      priority: "medium",
    },
    {
      name: "books",
      path: "asset_glb/books.glb",
      type: "gltf",
      priority: "medium",
    },
    {
      name: "newBed",
      path: "asset_glb/cute_stylized_bed_-_low_poly_-_game_ready.glb",
      type: "gltf",
      priority: "medium",
    },
  ];

  // Decorative assets that can load last
  const decorativeAssets = [
    {
      name: "cake",
      path: "asset_glb/strawberry_cake.glb",
      type: "gltf",
      priority: "low",
    },
    {
      name: "bunny",
      path: "asset_glb/bunny_plush_toy.glb",
      type: "gltf",
      priority: "low",
    },
    {
      name: "indoorPlantNew",
      path: "asset_glb/indoor_plant.glb",
      type: "gltf",
      priority: "low",
    },
    {
      name: "stringLightsNew",
      path: "asset_glb/simple_string_lights.glb",
      type: "gltf",
      priority: "low",
    },
    {
      name: "windowAsset",
      path: "asset_glb/window.glb",
      type: "gltf",
      priority: "low",
    },
  ];

  // Calculate total assets for progress tracking
  totalAssets =
    criticalAssets.length + secondaryAssets.length + decorativeAssets.length;
  loadedAssetsCount = 0;

  // Load critical assets first
  try {
    console.log("Loading critical assets...");
    await Promise.all(
      criticalAssets.map((asset) => loadAssetWithProgress(asset))
    );
    console.log("Critical assets loaded successfully!");

    // Start loading secondary assets in background
    setTimeout(() => {
      console.log("Loading secondary assets...");
      secondaryAssets.forEach((asset) => loadAssetWithProgress(asset));
    }, 100);

    // Start loading decorative assets after a delay
    setTimeout(() => {
      console.log("Loading decorative assets...");
      decorativeAssets.forEach((asset) => loadAssetWithProgress(asset));
    }, 500);
  } catch (error) {
    console.warn("Some critical assets failed to load:", error);
  }
}

// Load asset with progress tracking
function loadAssetWithProgress(asset) {
  return loadAsset(asset)
    .then(() => {
      loadedAssetsCount++;
      updateProgress();
      // Update room with the newly loaded asset
      updateRoomWithNewAssets();
    })
    .catch(() => {
      loadedAssetsCount++;
      updateProgress();
    });
}

// Update room with newly loaded assets
function updateRoomWithNewAssets() {
  console.log("Updating room with newly loaded assets...");

  // Only add assets that aren't already in the room
  addMissingAssetsToRoom();
  ensureRoomHotspots();

  // Update the mirror room to include new assets
  updateMirrorRoom();
}

// Update mirror room with new assets
function updateMirrorRoom() {
  if (!window.mirroredRoom) {
    console.warn("Mirrored room not found, recreating...");
    createMirrorReflection();
    return;
  }

  // Find all assets in the main room that don't exist in the mirror room
  const mainRoomAssets = [];
  room.traverse((child) => {
    if (child.name && child.name !== "" && child !== room) {
      mainRoomAssets.push(child);
    }
  });

  // Add missing assets to mirror
  mainRoomAssets.forEach((asset) => {
    // Check if this asset already exists in the mirror room
    const existingMirrorAsset = window.mirroredRoom.getObjectByName(asset.name);
    if (!existingMirrorAsset) {
      addAssetToMirror(asset);
    }
  });
}

// Add only missing assets to the room (optimized version)
function addMissingAssetsToRoom() {
  // Use the cute stylized bed if available, otherwise use regular bed
  let bedToUse = null;
  if (loadedAssets.newBed && !room.getObjectByName("bed")) {
    bedToUse = prepareAsset(loadedAssets.newBed);
    console.log("Using cute stylized bed");
  } else if (loadedAssets.bed && !room.getObjectByName("bed")) {
    bedToUse = prepareAsset(loadedAssets.bed);
    console.log("Using regular bed");
  }

  if (bedToUse) {
    bedToUse.name = "bed";
    bedToUse.position.set(-1.95, -1.75, -4.5);
    bedToUse.scale.set(3, 3, 3);
    bedToUse.rotation.y = 4.75;
    room.add(bedToUse);
    increaseBrightnessOnGroup(bedToUse, 0.97);
    if (isMobileMenuLayout()) boostSaturationOnGroup(bedToUse, 0.62);
    console.log("Added bed to room");
  }

  // Desk against the back wall
  const desk = prepareAsset(loadedAssets.table);
  if (desk && !room.getObjectByName("desk")) {
    desk.name = "desk";
    desk.position.set(1.5, -2.2, -3.5);
    desk.scale.set(3.0, 6.75, 3.0);
    desk.rotation.y = 0;
    room.add(desk);
    console.log("Added desk to room");
  }

  // Laptop on desk
  const laptop = prepareAsset(loadedAssets.laptop);
  if (laptop && !room.getObjectByName("laptop")) {
    laptop.name = "laptop";
    laptop.position.set(2.0, 0.0, -3.8);
    laptop.scale.set(4.0, 4.0, 4.0);
    laptop.rotation.y = 0;

    // Add glow effect to laptop
    addGlowEffectToBooks(laptop);

    room.add(laptop);
    console.log("Added laptop to room");
  }

  // Chair in front of desk
  const chair = prepareAsset(loadedAssets.chair);
  if (chair && !room.getObjectByName("chair")) {
    chair.name = "chair";
    chair.position.set(3.5, -2.0, -3.5);
    chair.scale.set(4.5, 4.5, 4.5);
    chair.rotation.y = Math.PI;
    boostSaturationOnGroup(chair, isMobileMenuLayout() ? 0.45 : 1.05);
    room.add(chair);
    console.log("Added chair to room");
  }

  // Lamp for decoration
  const lamp = prepareAsset(loadedAssets.lamp);
  if (lamp && !room.getObjectByName("lamp")) {
    lamp.name = "lamp";
    lamp.position.set(3.2, 0.0, -4.0);
    lamp.scale.set(3.75, 3.75, 3.75);
    room.add(lamp);
    console.log("Added lamp to room");
  }

  // Books for decoration on shelves
  const books = prepareAsset(loadedAssets.books);
  if (books && !room.getObjectByName("books")) {
    books.name = "books";
    books.position.set(2, 1.55, -4.0);
    books.scale.set(10.0, 10.0, 10.0);
    boostSaturationOnGroup(books, isMobileMenuLayout() ? 0.7 : 1.45);
    addGlowEffectToBooks(books);
    room.add(books);
    console.log("Added books to room");
  }

  // Indoor plant GLB placed on the shelf
  const shelfPlant = prepareAsset(loadedAssets.indoorPlantNew);
  if (shelfPlant && !room.getObjectByName("shelfPlant")) {
    shelfPlant.name = "shelfPlant";
    shelfPlant.position.set(1.5, 1.55, -4.35);
    shelfPlant.scale.set(1, 1, 1);
    shelfPlant.rotation.y = -Math.PI / 12;
    boostSaturationOnGroup(shelfPlant, isMobileMenuLayout() ? 0.8 : 1.4);
    room.add(shelfPlant);
    console.log("Added shelf plant to room");
  }

  // Second table
  const table2 = prepareAsset(loadedAssets.table2);
  if (table2 && !room.getObjectByName("table2")) {
    table2.name = "table2";
    table2.position.set(-4.8, -2.2, 3.75);
    table2.scale.set(1.75, 7, 3.5);
    table2.rotation.y = 0;
    room.add(table2);
    console.log("Added second table to room");
  }

  
  // Create shelves above the desk
  createShelves();

  // Add decorative assets (cake, bunny, etc.)
  addDecorativeAssets();
}

// Add decorative assets to the room
function addDecorativeAssets() {
  // Add cake on the second table
  if (loadedAssets.cake && !room.getObjectByName("cake")) {
    const cake = prepareAsset(loadedAssets.cake);
    if (cake) {
      cake.name = "cake";
      cake.position.set(-3.9, 0, 3); // Position on the second table
      cake.scale.set(0.5, 0.75, 0.5); // Make cake appropriately sized
      cake.rotation.y = Math.PI / 4; // Rotate cake for better presentation

      // Disable shadows for the cake
      cake.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = false;
          child.receiveShadow = false;
        }
      });

      // Add subtle glowing effect to cake
      addCakeGlowEffect(cake);

      room.add(cake);
      console.log("Added cake to room");
    }
  }

  // Add bunny plush on the bed
  if (loadedAssets.bunny && !room.getObjectByName("bunny")) {
    const bunny = prepareAsset(loadedAssets.bunny);
    if (bunny) {
      bunny.name = "bunny";
      // Position roughly on the top of the bed mattress
      bunny.position.set(-2.15, 0.15, -1.5);
      bunny.scale.set(2, 2, 2);
      bunny.rotation.y = Math.PI / 6;
      increaseBrightnessOnGroup(bunny, 7);

      // Ensure plush has soft look: no shadows and softer material
      if (bunny.traverse) {
        bunny.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = false;
            child.receiveShadow = false;
            if (child.material) {
              // Prefer keeping texture map while switching to Lambert for softer shading
              const textureMap = Array.isArray(child.material)
                ? child.material[0]?.map
                : child.material.map;
              const softMaterial = new THREE.MeshLambertMaterial({
                color: 0xffffff,
                map: textureMap || null,
              });
              child.material = softMaterial;
            }
          }
        });
      }

      // Add glowing effect to bunny
      addGlowEffectToBooks(bunny);

      room.add(bunny);
      console.log("Added bunny to room");
    }
  }

  // Add string lights
  if (loadedAssets.stringLightsNew && !room.getObjectByName("stringLights")) {
    const strLights = prepareAsset(loadedAssets.stringLightsNew);
    if (strLights) {
      const s1 = strLights.clone();
      s1.name = "stringLights";
      increaseBrightnessOnGroup(s1, 10);
      s1.position.set(-1.75, 3.45, -4.8);
      s1.scale.set(0.5, 1, 2);
      addGlowEffectToBooks(s1);
      room.add(s1);
      //addAssetToMirror(s1);
      console.log("Added string lights to room");
    }
  }

  // Add window asset
  if (loadedAssets.windowAsset && !room.getObjectByName("windowAsset")) {
    const windowAsset = prepareAsset(loadedAssets.windowAsset);
    if (windowAsset) {
      windowAsset.name = "windowAsset";
      windowAsset.position.set(-7.58, -0.5, 1.5); // nudged inboard, frame/curtain clear of left wall
      windowAsset.rotation.y = Math.PI;
      windowAsset.scale.set(0.05, 0.05, 0.05);
      room.add(windowAsset);
      console.log("Added window asset to room");
    }
  }
}

// Load individual asset
function loadAsset(asset) {
  return new Promise((resolve, reject) => {
    console.log(`Loading ${asset.name}...`);

    let loader;
    if (asset.type === "gltf" && gltfLoader) {
      loader = gltfLoader;
    } else if (asset.type === "fbx" && fbxLoader) {
      loader = fbxLoader;
    } else if (asset.type === "obj" && objLoader) {
      loader = objLoader;
    } else {
      console.warn(`No suitable loader for ${asset.name} (${asset.type})`);
      // Create a placeholder
      loadedAssets[asset.name] = createGenericPlaceholder();
      resolve();
      return;
    }

    loader.load(
      asset.path,
      (object) => {
        // For GLTF loader, the actual model is in object.scene
        if (asset.type === "gltf") {
          loadedAssets[asset.name] = object.scene;
          console.log(
            `Successfully loaded ${asset.name} - Type: ${object.scene.type}, Children: ${object.scene.children.length}`
          );
        } else {
          loadedAssets[asset.name] = object;
          console.log(
            `Successfully loaded ${asset.name} - Type: ${
              object.type
            }, Children: ${object.children ? object.children.length : "N/A"}`
          );
        }
        resolve();
      },
      undefined,
      (error) => {
        console.error(`Error loading ${asset.name}:`, error);
        // Create a placeholder on error
        loadedAssets[asset.name] = createGenericPlaceholder();
        resolve();
      }
    );
  });
}

// Create generic placeholder for failed loads
function createGenericPlaceholder() {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);
  return group;
}

// Add mouse controls for room rotation
function addMouseControls() {
  const canvas = document.getElementById("room-canvas");

  // Mouse down event
  canvas.addEventListener("mousedown", (event) => {
    isMouseDown = true;
    mouseX = event.clientX;
    mouseY = event.clientY;
    mouseDownX = event.clientX;
    mouseDownY = event.clientY;
    mouseDownTime = performance.now();
    canvas.style.cursor = "grabbing";
  });

  // Mouse up event
  canvas.addEventListener("mouseup", (event) => {
    isMouseDown = false;
    canvas.style.cursor = "grab";

    // A click is a press that barely moved; a drag that ends over a
    // menu item or object must not open a section.
    const moved = Math.hypot(event.clientX - mouseDownX, event.clientY - mouseDownY);
    if (moved < 6 && performance.now() - mouseDownTime < 1000) {
      handleRoomClick(event.clientX, event.clientY);
    }
  });

  // Mouse move event
  canvas.addEventListener("mousemove", (event) => {
    // Desktop hover: menu text (smooth scale in animate) and room objects
    if (!isMobileScreen() && !isMouseDown) {
      const hit = pickRoomTarget(event.clientX, event.clientY);
      hoveredMenuMesh = hit && hit.kind === "menu" ? hit.object : null;
      setHoveredHotspot(hit && hit.kind === "hotspot" ? hit.object : null, event.clientX, event.clientY);
      canvas.style.cursor = hit ? "pointer" : "grab";
    }

    if (isMouseDown) {
      const deltaX = event.clientX - mouseX;
      const deltaY = event.clientY - mouseY;

      // Update camera angles (inverted for natural grabbing feel)
      targetCameraAngleY -= deltaX * 0.01;
      // Keep the camera in front of the room: unclamped, a long drag
      // orbits behind the back wall and the menu/room are lost.
      targetCameraAngleY = Math.max(-0.5, Math.min(1.3, targetCameraAngleY));
      targetCameraAngleX += deltaY * 0.01;

      // Limit vertical angle to prevent going below 90 degrees with ground
      targetCameraAngleX = Math.max(
        0.1, // Minimum angle (slightly above 90 degrees)
        Math.min(Math.PI / 2 - 0.1, targetCameraAngleX)
      );

      mouseX = event.clientX;
      mouseY = event.clientY;
    }
  });

  // Mouse leave event
  canvas.addEventListener("mouseleave", () => {
    isMouseDown = false;
    canvas.style.cursor = "grab";
    hoveredMenuMesh = null;
    setHoveredHotspot(null);
  });

  // Mouse wheel event for zooming
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();

    // Zoom in/out based on wheel direction
    const zoomSpeed = 0.5;
    if (event.deltaY < 0) {
      // Zoom in
      targetCameraDistance = Math.max(6.5, targetCameraDistance - zoomSpeed);
    } else {
      // Zoom out
      targetCameraDistance = Math.min(isMobileMenuLayout() ? 17.5 : 15, targetCameraDistance + zoomSpeed);
    }
  });

  // Keyboard controls for zooming
  document.addEventListener("keydown", (event) => {
    const zoomSpeed = 0.5;
    switch (event.key) {
      case "+":
      case "=":
        // Zoom in
        targetCameraDistance = Math.max(6.5, targetCameraDistance - zoomSpeed);
        break;
      case "-":
        // Zoom out
        targetCameraDistance = Math.min(isMobileMenuLayout() ? 17.5 : 15, targetCameraDistance + zoomSpeed);
        break;
      case "0":
        // Reset zoom
        targetCameraDistance = 13; // reset to full-room view
        break;
    }
  });

  // Set initial cursor
  canvas.style.cursor = "grab";
  // Ensure touch gestures are captured by the canvas, not the browser
  canvas.style.touchAction = "none";

  // Mobile touch controls (only for mobile devices)
  if (isMobileScreen()) {
    // Touch start event
    canvas.addEventListener(
      "touchstart",
      (event) => {
        event.preventDefault();
        if (event.touches.length === 1) {
          isTouching = true;
          const touch = event.touches[0];
          lastTouchX = touch.clientX;
          lastTouchY = touch.clientY;
          touchStartX = touch.clientX;
          touchStartY = touch.clientY;
          touchStartAngleX = targetCameraAngleX;
          touchStartAngleY = targetCameraAngleY;
        } else if (event.touches.length === 2) {
          // Pinch gesture start
          isTouching = true;
          const touch1 = event.touches[0];
          const touch2 = event.touches[1];
          initialDistance = Math.sqrt(
            Math.pow(touch2.clientX - touch1.clientX, 2) +
              Math.pow(touch2.clientY - touch1.clientY, 2)
          );
          initialCameraDistance = targetCameraDistance;
        }
      },
      { passive: false }
    );

    // Touch move event
    canvas.addEventListener(
      "touchmove",
      (event) => {
        event.preventDefault();
        if (isTouching && event.touches.length === 1) {
          const touch = event.touches[0];
          const deltaX = touch.clientX - lastTouchX;
          const deltaY = touch.clientY - lastTouchY;

          // Update camera angles (inverted for natural touch feel)
          targetCameraAngleY -= deltaX * 0.01;
          targetCameraAngleY = Math.max(-0.5, Math.min(1.3, targetCameraAngleY));
          targetCameraAngleX += deltaY * 0.01;

          // Limit vertical angle to prevent going below 90 degrees with ground
          targetCameraAngleX = Math.max(
            0.1, // Minimum angle (slightly above 90 degrees)
            Math.min(Math.PI / 2 - 0.1, targetCameraAngleX)
          );

          lastTouchX = touch.clientX;
          lastTouchY = touch.clientY;
        } else if (isTouching && event.touches.length === 2) {
          // Pinch gesture - zoom in/out
          const touch1 = event.touches[0];
          const touch2 = event.touches[1];
          const currentDistance = Math.sqrt(
            Math.pow(touch2.clientX - touch1.clientX, 2) +
              Math.pow(touch2.clientY - touch1.clientY, 2)
          );

          if (initialDistance > 0) {
            const scale = currentDistance / initialDistance;
            targetCameraDistance = Math.max(
              6.5,
              Math.min(isMobileMenuLayout() ? 17.5 : 15, initialCameraDistance / scale)
            );
          }
        }
      },
      { passive: false }
    );

    // Touch end event
    canvas.addEventListener(
      "touchend",
      (event) => {
        event.preventDefault();

        // Only handle menu clicks for single touch
        if (event.touches.length === 0 && event.changedTouches.length === 1) {
          isTouching = false;
          initialDistance = 0;
          initialCameraDistance = 0;

          // Tap (not a swipe) opens menu items and room objects
          const touch = event.changedTouches[0];
          if (Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY) < 12) {
            handleRoomClick(touch.clientX, touch.clientY);
          }
        } else if (event.touches.length === 1) {
          // Transition from two fingers to one finger
          const touch = event.touches[0];
          lastTouchX = touch.clientX;
          lastTouchY = touch.clientY;
          touchStartX = touch.clientX;
          touchStartY = touch.clientY;
          touchStartAngleX = targetCameraAngleX;
          touchStartAngleY = targetCameraAngleY;
        }
      },
      { passive: false }
    );

    // Touch cancel event
    canvas.addEventListener(
      "touchcancel",
      (event) => {
        event.preventDefault();
        isTouching = false;
        initialDistance = 0;
        initialCameraDistance = 0;
      },
      { passive: false }
    );
  }
}

// Create the 3D room
function createBasicRoom() {
  console.log("Creating basic 3D room structure...");
  room = new THREE.Group();

  // Room walls
  createWalls();

  // Additional decorations (these don't require assets)
  createWindow();
  createSunlightBeams();
  createRoomDecor();

  // Create room reflection underneath the floor
  createMirrorReflection();

  scene.add(room);
  console.log("Basic 3D room created successfully!");
}

// Create 3D mobile menu with HTML text overlays
function createMobile3DMenu() {
  if (typeof THREE === "undefined" || !scene) return;
  if (mobileMenuGroup) {
    scene.remove(mobileMenuGroup);
  }

  mobileMenuGroup = new THREE.Group();
  mobileMenuGroup.name = "mobile3DMenu";

  // No background panel - just text floating in space

  // Menu items with title - shifted left by 3 units
  const menuItems = [
    {
      name: "title",
      position: { x: 7.75, y: 5, z: -5 },
      text: "sabrina do",
      isTitle: true,
    },
    {
      name: "about",
      position: { x: 7.5, y: 4.25, z: -5 },
      text: "about me",
    },
    {
      name: "projects",
      position: { x: 7.5, y: 3.5, z: -5 },
      text: "projects",
    },
    {
      name: "experience",
      position: { x: 7.5, y: 2.75, z: -5 },
      text: "work experience",
    },
    {
      name: "education",
      position: { x: 7.5, y: 2, z: -5 },
      text: "education",
    },
    {
      name: "contact",
      position: { x: 7.5, y: 1.25, z: -5 },
      text: "contact me",
    },
  ];

  mobileMenuButtons = [];

  scene.add(mobileMenuGroup);

  // Create HTML text overlays for the menu
  createMenuTextOverlays(menuItems);

  // Create reflection of the menu
  createMenuReflection();

  // 3D side titles only where they fit; mobile uses the HTML menu.
  update3DMenuVisibility();

  console.log("3D Mobile menu created successfully!");
}

// Create 3D text geometry for menu buttons
function createMenuTextOverlays(menuItems) {
  // Remove existing text overlays
  const existingOverlays = document.querySelectorAll(".menu-text-overlay");
  existingOverlays.forEach((overlay) => overlay.remove());

  // Create 3D text for each menu item
  menuItems.forEach((item, index) => {
    // Create text geometry using canvas texture - high resolution for stability
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = 2048;
    canvas.height = 512;

    // Enable better rendering
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    // Set canvas background
    context.fillStyle = "transparent";
    context.fillRect(0, 0, canvas.width, canvas.height);

    // Mobile-specific styling adjustments
    const isMobile = isMobileScreen();
    const fontSizeMultiplier = isMobile ? 1.2 : 1.0; // Larger text on mobile
    const outlineWidthMultiplier = isMobile ? 1.5 : 1.0; // Thicker outlines on mobile

    // Set text properties - fun font and thick text
    if (item.isTitle) {
      // Title styling - fun font, thick, dark brown with mobile optimizations
      context.fillStyle = "#2E2019"; // Dark brown for title
      context.font = `bold ${Math.floor(
        260 * fontSizeMultiplier
      )}px 'Fredoka', sans-serif`;
      context.textAlign = "left";
      context.textBaseline = "middle";

      // Create thick text with multiple outlines - enhanced for mobile
      context.lineWidth = 14 * outlineWidthMultiplier; // Very thick outline
      context.strokeStyle = "#33513f"; // Pink outline for title
      context.strokeText(item.text.toLowerCase(), 80, canvas.height / 2);

      context.lineWidth = 10 * outlineWidthMultiplier; // Thick middle outline
      context.strokeStyle = "#d9c7a7"; // Lighter pink
      context.strokeText(item.text.toLowerCase(), 80, canvas.height / 2);

      context.lineWidth = 6 * outlineWidthMultiplier; // Thick inner outline
      context.strokeStyle = "#ffffff"; // White inner outline
      context.strokeText(item.text.toLowerCase(), 80, canvas.height / 2);

      // Add shadow for better visibility on mobile
      if (isMobile) {
        context.shadowColor = "rgba(0, 0, 0, 0.8)";
        context.shadowBlur = 20;
        context.shadowOffsetX = 4;
        context.shadowOffsetY = 4;
      }

      // Fill the text
      context.fillText(item.text.toLowerCase(), 80, canvas.height / 2);

      // Reset shadow
      if (isMobile) {
        context.shadowColor = "transparent";
        context.shadowBlur = 0;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;
      }
    } else {
      // Menu item styling - fun font, thick, dark brown with mobile optimizations
      context.fillStyle = "#2E2019"; // Dark brown for menu items
      context.font = `bold ${Math.floor(
        240 * fontSizeMultiplier
      )}px 'Fredoka', sans-serif`;
      context.textAlign = "left";
      context.textBaseline = "middle";

      // Add subtle outline for menu items on mobile
      if (isMobile) {
        context.lineWidth = 8 * outlineWidthMultiplier;
        context.strokeStyle = "#ffffff"; // White outline for better visibility
        context.strokeText(item.text.toLowerCase(), 80, canvas.height / 2);
      }

      // Add shadow for better visibility on mobile
      if (isMobile) {
        context.shadowColor = "rgba(0, 0, 0, 0.6)";
        context.shadowBlur = 15;
        context.shadowOffsetX = 3;
        context.shadowOffsetY = 3;
      }

      // Fill the text
      context.fillText(item.text.toLowerCase(), 80, canvas.height / 2);

      // Reset shadow
      if (isMobile) {
        context.shadowColor = "transparent";
        context.shadowBlur = 0;
        context.shadowOffsetX = 0;
        context.shadowOffsetY = 0;
      }
    }

    // Create texture from canvas
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;

    // Create plane geometry for text - precise click alignment with mobile adjustments
    const geometryMultiplier = isMobile ? 1.2 : 1.0; // Larger click areas on mobile
    const textGeometry = item.isTitle
      ? new THREE.PlaneGeometry(
          5.5 * geometryMultiplier,
          1.6 * geometryMultiplier
        ) // Precise title click area
      : new THREE.PlaneGeometry(
          4.5 * geometryMultiplier,
          1.2 * geometryMultiplier
        ); // Precise menu click area
    const textMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide, // Make it visible from both sides
      alphaTest: 0.1, // Better transparency handling
      depthWrite: false, // Prevent depth issues
    });

    // No wireframe - clean text appearance

    // Create front-facing text
    const textMeshFront = new THREE.Mesh(textGeometry, textMaterial);
    textMeshFront.position.set(
      item.position.x,
      item.position.y,
      item.position.z
    );
    textMeshFront.rotation.y = 0; // Face forward (fixed direction)

    // Fixed draw order so overlapping transparent text planes never
    // re-sort and flicker against each other while switching hover.
    textMeshFront.renderOrder = 20 + index;
    textMeshFront.userData = { type: item.isTitle ? "title" : "menuText", sectionId: item.name, index: index };
    mobileMenuGroup.add(textMeshFront);

    if (!item.isTitle) {
      // The visual planes are 1.2 tall on 0.75 spacing, so they overlap;
      // raycasting them made hover jump between neighbours. Click/hover
      // uses a separate invisible hit plane that fits the spacing.
      const hitMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4 * geometryMultiplier, 0.72),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.set(item.position.x, item.position.y, item.position.z);
      hitMesh.userData = {
        type: "menuButton",
        sectionId: item.name,
        index: index,
        visual: textMeshFront,
      };
      mobileMenuGroup.add(hitMesh);
      mobileMenuButtons.push(hitMesh);
    }
  });
}

// Create reflection of the 3D menu
function createMenuReflection() {
  if (!mobileMenuGroup) return;

  if (mirroredMenuGroup) {
    scene.remove(mirroredMenuGroup);
  }

  // Clone the entire menu group
  mirroredMenuGroup = mobileMenuGroup.clone();

  // Flip the mirrored menu vertically around the floor plane (y = -2.25)
  mirroredMenuGroup.scale.y = -1;
  // Position the mirrored menu so it reflects across the floor plane
  mirroredMenuGroup.position.y = -5.5;

  // Make the mirrored menu look like a water reflection (furniture layer,
  // clipped below the floor like the room reflection)
  mirroredMenuGroup.traverse((child) => {
    if (child.isMesh) applyMirrorStyle(child, 0.25, 3);
  });

  // Add the mirrored menu to the scene
  scene.add(mirroredMenuGroup);
}

// Toggle 3D mobile menu
function toggleMobile3DMenu() {
  if (!mobileMenuGroup) return;

  isMobile3DMenuActive = !isMobile3DMenuActive;
  mobileMenuGroup.visible = isMobile3DMenuActive && !isMobileMenuLayout();
  if (mirroredMenuGroup) mirroredMenuGroup.visible = mobileMenuGroup.visible;

  // Always hide the regular modal
  const regularModal = document.getElementById("navigation-modal");
  if (regularModal) {
    regularModal.style.display = "none"; // Always hide regular modal
  }

  console.log("3D Mobile menu toggled:", isMobile3DMenuActive);
}

// Handle 3D menu button clicks
function handle3DMenuClick(intersected) {
  if (!intersected || !intersected.userData || intersected.userData.type !== "menuButton") return;
  showContentSection(intersected.userData.sectionId);
}

// Raycast menu hit planes first, then room-object proxies.
// Among overlapping object proxies the smallest (most specific) wins,
// so the laptop beats the desk/books boxes around it.
function pickRoomTarget(clientX, clientY) {
  if (!camera) return null;
  const mouse = new THREE.Vector2(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouse, camera);
  if (mobileMenuGroup && mobileMenuGroup.visible && mobileMenuButtons.length) {
    const menuHits = raycaster.intersectObjects(mobileMenuButtons, false);
    if (menuHits.length) return { kind: "menu", object: menuHits[0].object };
  }
  if (roomHotspotProxies.length) {
    const hits = raycaster.intersectObjects(roomHotspotProxies, false);
    if (hits.length) {
      hits.sort((a, b) => a.object.userData.volume - b.object.userData.volume);
      return { kind: "hotspot", object: hits[0].object };
    }
  }
  return null;
}

function handleRoomClick(clientX, clientY) {
  const hit = pickRoomTarget(clientX, clientY);
  if (!hit) return;
  if (hit.kind === "menu") {
    handle3DMenuClick(hit.object);
  } else {
    const cfg = hit.object.userData.hotspot;
    if (cfg.url) {
      window.open(cfg.url, "_blank", "noopener");
      return;
    }
    targetCameraAngleY = cfg.angleY;
    targetCameraAngleX = cfg.angleX;
    targetCameraDistance = cfg.distance;
    showContentSection(cfg.section);
  }
}

// Invisible bounding-box proxies for clickable room objects; assets load
// progressively, so this is retried until every named object exists.
function ensureRoomHotspots() {
  if (!room || typeof THREE === "undefined") return;
  Object.keys(ROOM_HOTSPOTS).forEach((name) => {
    if (roomHotspotProxies.some((proxy) => proxy.userData.objectName === name)) return;
    const obj = room.getObjectByName(name);
    if (!obj) return;
    obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    // Slightly inset so neighbouring proxies overlap less
    size.multiplyScalar(0.92);
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    proxy.position.copy(center);
    // Clone materials so glow pulse does not leak into the mirror copy
    obj.traverse((child) => {
      if (child.isMesh && child.material && !child.userData.glowCloned) {
        child.material = Array.isArray(child.material)
          ? child.material.map((m) => m.clone())
          : child.material.clone();
        child.userData.glowCloned = true;
      }
    });
    proxy.userData = {
      type: "roomHotspot",
      objectName: name,
      hotspot: ROOM_HOTSPOTS[name],
      target: obj,
      volume: size.x * size.y * size.z,
      glowMaterials: [],
    };
    obj.traverse((child) => {
      if (child.isMesh && child.material) {
        (Array.isArray(child.material) ? child.material : [child.material]).forEach((mat) => {
          if (mat.emissive) proxy.userData.glowMaterials.push(mat);
        });
      }
    });
    room.add(proxy);
    roomHotspotProxies.push(proxy);
  });
}

function setHoveredHotspot(proxy, clientX, clientY) {
  if (hoveredHotspot !== proxy) {
    hoveredHotspot = proxy;
    if (hotspotOutline) {
      // Outline shells are children of the object's own meshes
      hotspotOutline.forEach((shell) => {
        if (shell.parent) shell.parent.remove(shell);
        shell.material.dispose();
      });
      hotspotOutline = null;
    }
    if (proxy) {
      // Inverted-hull outline per mesh: a slightly scaled BackSide copy
      // of each mesh's own geometry, so the highlight hugs the object's
      // actual shape (cake, books, laptop) instead of a bounding box.
      hotspotOutline = [];
      const meshes = [];
      proxy.userData.target.traverse((child) => {
        if (child.isMesh && child.geometry && !(child.userData && child.userData.isGlowMesh))
          meshes.push(child);
      });
      meshes.forEach((mesh) => {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
        const shell = new THREE.Mesh(
          mesh.geometry,
          new THREE.MeshBasicMaterial({
            color: 0xc99a4a,
            side: THREE.BackSide,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          })
        );
        const k = 1.045;
        shell.scale.set(k, k, k);
        // Scale about the geometry centre, not the mesh origin
        shell.position.copy(center).multiplyScalar(1 - k);
        shell.renderOrder = 29;
        shell.userData.isOutlineShell = true;
        mesh.add(shell);
        hotspotOutline.push(shell);
      });
    }
  }
  if (!hotspotLabelEl) {
    hotspotLabelEl = document.createElement("div");
    hotspotLabelEl.id = "room-object-label";
    hotspotLabelEl.style.cssText =
      "position:fixed;pointer-events:none;z-index:9999;padding:4px 10px;border-radius:999px;" +
      "background:rgba(46,32,25,0.85);color:#fff;font:600 13px system-ui,sans-serif;" +
      "transform:translate(-50%,-160%);opacity:0;transition:opacity 0.15s ease;white-space:nowrap;";
    document.body.appendChild(hotspotLabelEl);
  }
  if (proxy && clientX !== undefined) {
    hotspotLabelEl.textContent = proxy.userData.hotspot.label;
    hotspotLabelEl.style.left = clientX + "px";
    hotspotLabelEl.style.top = clientY + "px";
    hotspotLabelEl.style.opacity = "1";
  } else if (!proxy) {
    hotspotLabelEl.style.opacity = "0";
  }
}

// Add mobile menu toggle button
function addMobileMenuToggle() {
  // Remove existing toggle button
  const existingToggle = document.getElementById("mobile-menu-toggle");
  if (existingToggle) {
    existingToggle.remove();
  }

  // Create a floating toggle button for mobile
  const toggleButton = document.createElement("button");
  toggleButton.id = "mobile-menu-toggle";
  toggleButton.innerHTML = "☰";
  toggleButton.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 50px;
    height: 50px;
    border-radius: 50%;
    background: rgba(230, 188, 196, 0.9);
    border: 2px solid #8b4513;
    color: #8b4513;
    font-size: 20px;
    font-weight: bold;
    cursor: pointer;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    backdrop-filter: blur(10px);
    transition: all 0.3s ease;
  `;

  // Add hover effects
  toggleButton.addEventListener("mouseenter", () => {
    toggleButton.style.background = "rgba(237, 202, 209, 0.95)";
    toggleButton.style.transform = "scale(1.05)";
  });

  toggleButton.addEventListener("mouseleave", () => {
    toggleButton.style.background = "rgba(230, 188, 196, 0.9)";
    toggleButton.style.transform = "scale(1)";
  });

  // Add click handler
  toggleButton.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleMobile3DMenu();
  });

  document.body.appendChild(toggleButton);
  console.log("Mobile menu toggle button added");
}

// Clean up and prepare asset for use
function prepareAsset(asset) {
  if (!asset || !asset.clone) return null;

  const cloned = asset.clone();

  // Ensure the object is properly positioned and scaled
  if (cloned.traverse) {
    cloned.traverse((child) => {
      if (child.isMesh) {
        // Ensure proper material and visibility
        child.castShadow = true;
        child.receiveShadow = true;

        // Fix any potential material issues
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach((mat) => {
              if (mat) mat.needsUpdate = true;
            });
          } else {
            child.material.needsUpdate = true;
          }
        }
      }
    });
  }

  // Don't apply saturation boost to all assets - let individual assets handle their own styling
  // boostSaturationOnGroup(cloned, 1.2);

  return cloned;
}

// --- Mirror reflection helpers ---
// The room is mirrored across y = -2.75 (the underside of the floor base:
// mirroredRoom.scale.y = -1, position.y = -5.5). Everything reflected must
// stay below that plane, so reflected materials share a clipping plane just
// under the floor base (slightly below -2.75 so the mirrored floor-base top
// face is not coplanar with the real one and cannot z-fight).
function getMirrorClippingPlane() {
  if (!window.mirrorClippingPlane) {
    window.mirrorClippingPlane = new THREE.Plane(
      new THREE.Vector3(0, -1, 0),
      -2.78
    );
  }
  return window.mirrorClippingPlane;
}

// True if the node or any ancestor below the mirrored root is room shell
// (floor/walls/trims/sky/beams). The root itself is never shell.
function isRoomShellNode(node, root) {
  let current = node;
  while (current && current !== root) {
    if (current.userData && current.userData.isRoomShell) return true;
    current = current.parent;
  }
  return false;
}

function makeReflectionMaterial(material, opacity, darken, depthWrite) {
  const reflectionMaterial = material.clone();
  reflectionMaterial.transparent = true;
  reflectionMaterial.opacity = opacity;
  reflectionMaterial.depthWrite = !!depthWrite;
  reflectionMaterial.depthTest = true; // still hidden behind the real floor
  reflectionMaterial.clippingPlanes = [getMirrorClippingPlane()];
  if (reflectionMaterial.color) {
    reflectionMaterial.color.multiplyScalar(darken || 0.4); // Darker
    // Add subtle blue tint for water effect
    reflectionMaterial.color.r *= 0.8;
    reflectionMaterial.color.g *= 0.9;
    reflectionMaterial.color.b *= 1.1;
  }
  return reflectionMaterial;
}

// Style one mirrored mesh: no shadows, explicit draw order (shell first,
// furniture/menu after so big wall planes never paint over furniture),
// clipped below the floor.
function applyMirrorStyle(child, opacity, renderOrder, darken, depthWrite) {
  child.castShadow = false;
  child.receiveShadow = false;
  child.renderOrder = renderOrder;
  if (child.material) {
    child.material = Array.isArray(child.material)
      ? child.material.map((material) =>
          makeReflectionMaterial(material, opacity, darken, depthWrite)
        )
      : makeReflectionMaterial(child.material, opacity, darken, depthWrite);
  }
}

// Create mirror reflection of the scene
function createMirrorReflection() {
  // Clone the entire room
  const mirroredRoom = room.clone();

  // Flip the mirrored room vertically around the floor plane (y = -2.25)
  mirroredRoom.scale.y = -1;
  // Position the mirrored room so it reflects across the floor plane (y = -2.25)
  // This was working correctly for manually created items
  mirroredRoom.position.y = -5.5;

  // Full mirror reflection: room shell (floor/walls/trims/sky/beams) and
  // furniture both reflect. The shell is fainter and drawn first
  // (renderOrder 2), furniture after it (renderOrder 3), so the big
  // reflected wall planes never paint over the reflected furniture the way
  // default transparent sorting did. Everything is clipped below the floor.
  mirroredRoom.visible = true;
  mirroredRoom.traverse((child) => {
    // Skip glow meshes and light effects (beams/sky) in the reflection:
    // reflected beam streaks read as overlapping translucent slabs
    let node = child;
    let noMirror = false;
    while (node && node !== mirroredRoom) {
      if (node.userData && (node.userData.isGlowMesh || node.userData.noMirror))
        noMirror = true;
      node = node.parent;
    }
    if (noMirror) {
      child.visible = false;
      return;
    }
    if (!child.isMesh) return;
    if (isRoomShellNode(child, mirroredRoom)) {
      // Shell writes depth: reflected walls occlude each other properly
      // instead of stacking see-through over the reflected furniture
      applyMirrorStyle(child, 0.2, 2, 0.65, true);
    } else {
      applyMirrorStyle(child, 0.32, 3, 0.5);
    }
  });

  // Add the mirrored room to the scene
  scene.add(mirroredRoom);

  // Store reference to mirrored room for adding new assets later
  window.mirroredRoom = mirroredRoom;

  console.log("Room reflection created successfully (full shell + furniture, clipped below floor)!");
}

// Add new asset to mirror reflection
function addAssetToMirror(asset) {
  if (!window.mirroredRoom) {
    console.warn("Mirrored room not found, cannot add asset to mirror");
    return;
  }

  // Clone the asset for the mirror
  const mirroredAsset = asset.clone();
  mirroredAsset.scale.y = asset.scale.y; // Flip vertically
  mirroredAsset.scale.x = asset.scale.x;
  mirroredAsset.scale.z = asset.scale.z;

  // Apply mirror transformation - flip vertically and position correctly
  // Position the mirrored asset to create a proper reflection across the floor plane (y = -2.25)
  // Since the mirrored room is positioned at y = -4.5, we need to position assets relative to that
  // For proper mirror reflection: mirroredY = -4.5 - assetY (relative to mirrored room position)
  mirroredAsset.position.y = -1 + asset.position.y;

  // Apply reflection material to the mirrored asset (furniture layer)
  mirroredAsset.traverse((child) => {
    if (child.userData && child.userData.isGlowMesh) {
      child.visible = false;
      return;
    }
    if (child.isMesh) applyMirrorStyle(child, 0.32, 3, 0.5);
  });

  // Add to mirrored room
  window.mirroredRoom.add(mirroredAsset);
  console.log(
    `Added ${asset.name} to mirror at position (${mirroredAsset.position.x}, ${mirroredAsset.position.y}, ${mirroredAsset.position.z})`
  );
}

// Procedural decor that makes the room feel lived-in and sunlit:
// layered rug, framed posters, photo strip, string lights, plants,
// a window light patch and dust motes. Everything is plain geometry
// with canvas textures, added before the mirror clone so it reflects.
function makePosterTexture(draw) {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 320;
  draw(canvas.getContext("2d"), 256, 320);
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

function createRoomDecor() {
  const decor = new THREE.Group();
  decor.name = "roomDecor";
  const lam = (color) => new THREE.MeshLambertMaterial({ color });

  // Layered oval rug in the middle of the floor (floor top is y=-2)
  const rugLayers = [
    [2.6, 0x33513f], [2.25, 0xefe6d4], [1.85, 0x5a4030], [1.4, 0xe7dcc6],
  ];
  rugLayers.forEach(([r, color], i) => {
    const rug = new THREE.Mesh(new THREE.CircleGeometry(r, 48), lam(color));
    rug.rotation.x = -Math.PI / 2;
    rug.scale.set(1.25, 0.85, 1);
    rug.position.set(0.2, -1.99 + i * 0.008, 0.7);
    rug.receiveShadow = true;
    decor.add(rug);
  });

  // Warm patch of window light spilling across the floor
  const patch = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xffe9bb, transparent: true, opacity: 0.16, depthWrite: false })
  );
  patch.rotation.x = -Math.PI / 2;
  patch.rotation.z = 0.5;
  patch.position.set(-2.2, -1.955, -0.9);
  patch.renderOrder = 2;
  patch.userData.noMirror = true;
  decor.add(patch);

  // Framed posters on the back wall (inner face z=-5)
  const posterDraws = [
    (c, w, h) => { // sun over hills
      c.fillStyle = "#f7e8d5"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#c99a4a"; c.beginPath(); c.arc(w/2, h*0.42, 52, 0, 7); c.fill();
      c.fillStyle = "#7d9170"; c.beginPath(); c.moveTo(0, h); c.quadraticCurveTo(w*0.4, h*0.55, w, h*0.8); c.lineTo(w, h); c.fill();
      c.fillStyle = "#33513f"; c.beginPath(); c.moveTo(0, h); c.quadraticCurveTo(w*0.7, h*0.7, w, h); c.fill();
    },
    (c, w, h) => { // arch + stripes, photo-print feel
      c.fillStyle = "#f3e3d3"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#33513f"; c.beginPath(); c.arc(w/2, h*0.45, 70, Math.PI, 0); c.rect(w/2-70, h*0.45, 140, h*0.4); c.fill();
      c.fillStyle = "#c99a4a"; c.fillRect(0, h*0.82, w, 10); c.fillRect(0, h*0.9, w, 10);
    },
    (c, w, h) => { // sea + sky bands
      const bands = ["#dfe5d8", "#9db29a", "#33513f", "#efe6d4"];
      bands.forEach((b, i) => { c.fillStyle = b; c.fillRect(0, h*i/4, w, h/4); });
      c.fillStyle = "#fff6e8"; c.beginPath(); c.arc(w*0.72, h*0.18, 30, 0, 7); c.fill();
    },
  ];
  const posterSpots = [
    { x: -3.7, y: 3.3, w: 1.35, h: 1.7, tilt: -0.02 },
    { x: -2.05, y: 3.65, w: 1.05, h: 1.3, tilt: 0.015 },
    { x: -0.75, y: 3.25, w: 1.2, h: 1.5, tilt: -0.01 },
  ];
  posterSpots.forEach((spot, i) => {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(spot.w + 0.09, spot.h + 0.09, 0.05), lam(0x5a4030));
    frame.position.set(spot.x, spot.y, -4.96);
    frame.rotation.z = spot.tilt;
    decor.add(frame);
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(spot.w, spot.h),
      new THREE.MeshLambertMaterial({ map: makePosterTexture(posterDraws[i]) })
    );
    art.position.set(spot.x, spot.y, -4.93);
    art.rotation.z = spot.tilt;
    decor.add(art);
  });

  // Photo strip pinned on the left wall (inner face x=-5), clear of window
  for (let i = 0; i < 4; i++) {
    const print = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.78),
      new THREE.MeshLambertMaterial({ map: makePosterTexture(posterDraws[i % 3]) })
    );
    print.rotation.y = Math.PI / 2;
    print.rotation.z = (i % 2 ? 1 : -1) * 0.03;
    print.position.set(-4.96, 2.9 - (i % 2) * 0.95, 1.6 + Math.floor(i / 2) * 0.85);
    decor.add(print);
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.86), lam(0xffffff));
    backing.rotation.y = Math.PI / 2;
    backing.position.set(-4.975, print.position.y, print.position.z);
    decor.add(backing);
  }

  // String lights sagging along the back wall: cord + warm bulbs
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const cordMat = new THREE.LineBasicMaterial({ color: 0x8a6a4f });
  const spans = [[-4.7, -1.6], [-1.6, 1.5], [1.5, 4.7]];
  spans.forEach(([x0, x1]) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(new THREE.Vector3(
        x0 + (x1 - x0) * t,
        5.05 - Math.sin(t * Math.PI) * 0.35,
        -4.88
      ));
    }
    decor.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cordMat));
    for (let i = 1; i < 8; i++) {
      const p = pts[Math.floor((i / 8) * 24)];
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), bulbMat);
      bulb.position.set(p.x, p.y - 0.09, p.z);
      decor.add(bulb);
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), lam(0x8a6a4f));
      drop.position.set(p.x, p.y - 0.03, p.z);
      decor.add(drop);
    }
  });

  // Floor plants: terracotta pot + layered leaf cones/spheres
  function floorPlant(x, z, scale) {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.55, 14), lam(0xa9714f));
    pot.position.y = 0.28; pot.castShadow = true; g.add(pot);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.1, 14), lam(0x8a5a3b));
    rim.position.y = 0.56; g.add(rim);
    const greens = [0x33513f, 0x4c6b52, 0x2a4434];
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 1.15, 7),
        lam(greens[i % 3])
      );
      const a = (i / 9) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.2, 1.05, Math.sin(a) * 0.2);
      leaf.rotation.set(Math.sin(a) * 0.45, 0, Math.cos(a) * 0.45);
      leaf.castShadow = true;
      g.add(leaf);
    }
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), lam(0x4c6b52));
    crown.position.y = 1.35; crown.scale.y = 1.3; crown.castShadow = true; g.add(crown);
    g.position.set(x, -2, z);
    g.scale.setScalar(scale);
    decor.add(g);
  }
  floorPlant(-4.35, 0.9, 1.15);   // by the window light
  floorPlant(4.45, -4.35, 0.95);  // back-right corner
  floorPlant(4.55, 2.6, 0.8);     // front-right, frames the view

  // Cushions + a small stack of books on the rug
  [[-0.9, 1.5, 0x33513f, 0.4], [1.15, 1.9, 0xe7dcc6, -0.3]].forEach(([x, z, color, rot]) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.85), lam(color));
    cushion.position.set(x, -1.86, z);
    cushion.rotation.y = rot;
    cushion.castShadow = true; cushion.receiveShadow = true;
    decor.add(cushion);
  });
  [0x5a4030, 0x33513f, 0xe7dcc6].forEach((color, i) => {
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.55 - i * 0.06, 0.09, 0.42 - i * 0.04), lam(color));
    book.position.set(0.15, -1.92 + i * 0.095, 1.75);
    book.rotation.y = i * 0.35;
    book.castShadow = true;
    decor.add(book);
  });

  // Dust motes drifting in the window light
  const moteCount = 90;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = -4.6 + Math.random() * 3.4;
    motePos[i * 3 + 1] = -1.6 + Math.random() * 4.4;
    motePos[i * 3 + 2] = -2.4 + Math.random() * 2.4;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xffe9bb, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  motes.userData.noMirror = true;
  decor.add(motes);

  room.add(decor);
}

// Create shelves above the desk
function createShelves() {
  const shelfMaterial = new THREE.MeshLambertMaterial({ color: 0x5a4030 }); // White color

  // Top shelf
  const shelfGeometry = new THREE.BoxGeometry(3, 0.1, 1);
  const topShelf = new THREE.Mesh(shelfGeometry, shelfMaterial);
  topShelf.position.set(2.5, 1.5, -4.5);
  topShelf.castShadow = true;
  room.add(topShelf);

  // Add plant on the shelf
  createPlant(1.5, 1.6, -4.5); // Light green
}

// Generate a warm wood planks texture using a canvas, suitable for repeating
function createWoodPlanksTexture({
  planks = 6,
  baseColor = "#c9916a",
  variation = 12,
  seamColor = "#7b4f34",
} = {}) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Helper to clamp values
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  // Convert hex color to rgb
  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m
      ? {
          r: parseInt(m[1], 16),
          g: parseInt(m[2], 16),
          b: parseInt(m[3], 16),
        }
      : { r: 201, g: 145, b: 106 };
  }

  const base = hexToRgb(baseColor);

  // Draw planks as horizontal bands with subtle per-plank color variation
  const plankHeight = size / planks;
  for (let i = 0; i < planks; i++) {
    const dv = (Math.random() * 2 - 1) * variation;
    const r = clamp(base.r + dv, 0, 255);
    const g = clamp(base.g + dv * 0.7, 0, 255);
    const b = clamp(base.b + dv * 0.4, 0, 255);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, i * plankHeight, size, plankHeight);

    // Add subtle grain lines within the plank
    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = "#000";
    for (let x = 0; x < size; x += 6 + Math.random() * 10) {
      const y = i * plankHeight + Math.random() * plankHeight;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 30 + Math.random() * 40, y + (Math.random() - 0.5) * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Plank seam
    if (i > 0) {
      ctx.fillStyle = seamColor;
      ctx.fillRect(0, i * plankHeight - 2, size, 2);
    }
  }

  // Vertical seams to suggest staggered joints
  ctx.fillStyle = seamColor;
  for (let x = 0; x < size; x += size / 4) {
    ctx.fillRect(x, 0, 1, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createWalls() {
  // Custom wall color as requested
  const backWallMaterial = new THREE.MeshLambertMaterial({ color: 0xf2ead9 });
  const leftWallMaterial = new THREE.MeshLambertMaterial({ color: 0xece1cc });
  const trimMaterial = new THREE.MeshLambertMaterial({ color: 0x5a4030 });

  // Floor - made thicker with box geometry
  const floorGeometry = new THREE.BoxGeometry(9.99, 0.5, 9.99); // x/z [-4.99, 5]: hair clear of wall faces
  const woodTexture = createWoodPlanksTexture({
    planks: 8,
    baseColor: "#a97a55", // brighter, warmer base
    variation: 18,
    seamColor: "#6e4c33",
  });
  woodTexture.repeat.set(2, 3);
  const floorMaterial = new THREE.MeshLambertMaterial({
    map: woodTexture,
    color: 0xc4a582, // walnut floor tint
  });
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  // No rotation needed for box geometry - it's already oriented correctly
  floor.position.set(0.005, -2.25, 0.005);
  floor.receiveShadow = true;
  floor.castShadow = true; // Floor can now cast shadows too
  room.add(floor);

  // Darker base layer underneath the wooden floor. Sized to abut the
  // floor underside (y = -2.5) and the inner wall faces (x = -5, z = -5)
  // instead of intersecting them; the front/right overhang is kept.
  // Spans x [-5, 5.25], y [-2.75, -2.5], z [-5, 5.1].
  const floorBaseGeometry = new THREE.BoxGeometry(10.24, 0.24, 10.09); // top y=-2.51, hair under floor
  const floorBaseMaterial = new THREE.MeshLambertMaterial({
    color: 0x251502, // Very dark brown/black base
  });
  const floorBase = new THREE.Mesh(floorBaseGeometry, floorBaseMaterial);
  floorBase.position.set(0.13, -2.63, 0.055); // x [-4.99, 5.25], z [-4.99, 5.1]
  floorBase.receiveShadow = true;
  floorBase.castShadow = true;
  room.add(floorBase);

  // Removed decorative elements for simpler aesthetic

  // Back wall. Spans x [-5.3, 5] (owns the corner block, right end flush
  // with the floor edge), y [-2.75, 5.5] (floor-base underside to trim),
  // z [-5.3, -5] (inner face flush with the floor edge). The left wall
  // starts at z = -5, so the two walls abut at the corner with no overlap.
  const backWallGeometry = new THREE.BoxGeometry(10.3, 8.25, 0.3);
  const backWall = new THREE.Mesh(backWallGeometry, backWallMaterial);
  backWall.position.set(-0.15, 1.375, -5.15);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  room.add(backWall);

  // Left wall as ONE extruded piece with a real window hole, instead of
  // four manually placed blocks whose shared faces were coplanar
  // (z-fighting seams). Shape x = -roomZ, shape y = roomY; extruded
  // 0.3 thick, rotated so thickness runs x [-5.3, -5]. Outer span
  // z [-4.99, 5] (hair clear of the back wall inner face z = -5),
  // y [-2.75, 5.5]; window hole z [-2.1, -1] x y [0.75, 3.3].
  const leftWallShape = new THREE.Shape();
  leftWallShape.moveTo(-5, -2.75);
  leftWallShape.lineTo(4.99, -2.75);
  leftWallShape.lineTo(4.99, 5.5);
  leftWallShape.lineTo(-5, 5.5);
  leftWallShape.closePath();
  const windowHole = new THREE.Path();
  windowHole.moveTo(1, 0.75);
  windowHole.lineTo(2.1, 0.75);
  windowHole.lineTo(2.1, 3.3);
  windowHole.lineTo(1, 3.3);
  windowHole.closePath();
  leftWallShape.holes.push(windowHole);
  const leftWallGeometry = new THREE.ExtrudeGeometry(leftWallShape, {
    depth: 0.3,
    bevelEnabled: false,
  });
  const leftWall = new THREE.Mesh(leftWallGeometry, leftWallMaterial);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.x = -5.3;
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  room.add(leftWall);

  // Top border/trim for back wall
  // Back trim spans x [-5.4, 5.1], z [-5.4, -4.8] and owns the corner;
  // the left trim abuts it at z = -4.8 instead of overlapping it.
  const backWallTrimGeometry = new THREE.BoxGeometry(10.4, 0.3, 0.6); // x [-5.4, 5], right end flush with wall

  const backWallTrimMaterial = new THREE.MeshLambertMaterial({
    color: 0x5a4030,
  }); // Simple dark brown color
  const backWallTrim = new THREE.Mesh(
    backWallTrimGeometry,
    backWallTrimMaterial
  );
  backWallTrim.position.z = -5.1; // Positioned at the front edge of the wall
  backWallTrim.position.x = -0.15;
  backWallTrim.position.y = 5.66; // bottom y=5.51, hair above wall top
  backWallTrim.castShadow = true;
  backWallTrim.receiveShadow = true;
  room.add(backWallTrim);

  // Top border/trim for left wall
  const leftWallTrimGeometry = new THREE.BoxGeometry(0.6, 0.3, 9.78); // z [-4.78, 5], hair clear of back trim face
  const leftWallTrimMaterial = new THREE.MeshLambertMaterial({
    color: 0x5a4030,
  }); // Simple dark brown color
  const leftWallTrim = new THREE.Mesh(
    leftWallTrimGeometry,
    leftWallTrimMaterial
  );
  leftWallTrim.position.set(-5.1, 5.66, 0.11); // Abuts the back trim at the corner, no coplanar face
  leftWallTrim.castShadow = true;
  leftWallTrim.receiveShadow = true;
  room.add(leftWallTrim);

  // Tag the room shell (floor, walls, trims) so the mirror reflection can
  // draw it fainter and before the furniture. Tag only the shell children
  // added so far, never the room root itself.
  room.children.forEach((shellChild) => {
    shellChild.traverse((child) => {
      child.userData.isRoomShell = true;
    });
  });
}

// Removed floor trim function for simpler aesthetic
function createFloorTrim() {
  // Function removed for simpler aesthetic
}

// Removed decorative elements for simpler aesthetic
function createRoomDecorations() {
  // Function removed for simpler aesthetic
}

// Removed decorative functions for simpler aesthetic

function createPlant(x, y, z, plantColor = 0x2e7d32) {
  const plantGroup = new THREE.Group();

  // Cute pot - pastel colors
  const potGeometry = new THREE.CylinderGeometry(0.15, 0.15, 0.2, 8);
  const potMaterial = new THREE.MeshLambertMaterial({ color: 0xa9714f }); // Pink pot
  const pot = new THREE.Mesh(potGeometry, potMaterial);
  pot.position.set(0, 0, 0);
  pot.castShadow = true;
  plantGroup.add(pot);

  // Cute plant - customizable color
  const plantGeometry = new THREE.SphereGeometry(0.2, 8, 6);
  const plantMaterial = new THREE.MeshLambertMaterial({ color: plantColor });
  const plant = new THREE.Mesh(plantGeometry, plantMaterial);
  plant.position.set(0, 0.2, 0);
  plant.scale.set(1, 1.5, 1);
  plant.castShadow = true;
  plantGroup.add(plant);

  // Add small flowers
  for (let i = 0; i < 3; i++) {
    const flowerGeometry = new THREE.SphereGeometry(0.03, 4, 4);
    const flowerMaterial = new THREE.MeshLambertMaterial({ color: 0xe7dcc6 }); // Hot pink flowers
    const flower = new THREE.Mesh(flowerGeometry, flowerMaterial);
    flower.position.set(
      (Math.random() - 0.5) * 0.3,
      0.3 + Math.random() * 0.1,
      (Math.random() - 0.5) * 0.3
    );
    flower.castShadow = true;
    plantGroup.add(flower);
  }

  plantGroup.position.set(x, y, z);
  room.add(plantGroup);
}

// Setup bloom postprocessing effect
function setupBloomEffect() {
  // Currently using simpler glow method instead of bloom postprocessing
  // This function is kept for future bloom implementation if needed
}

// Add glowing effect to books using controlled glow meshes
function addGlowEffectToBooks(books) {
  // Mark this object as processed to prevent infinite loops
  books.userData = {
    glowProcessed: true,
    glowMeshes: [],
  };

  books.traverse((child) => {
    if (
      child.isMesh &&
      child.material &&
      !child.userData.glowProcessed &&
      !child.userData.isGlowMesh
    ) {
      // Mark this child as processed
      child.userData = { glowProcessed: true };

      // Create very subtle, natural glow
      const glowLayers = [
        {
          scale: 1.01,
          opacity: 0.04,
          color: 0xd9b878,
          blending: THREE.AdditiveBlending,
        },
        {
          scale: 1.03,
          opacity: 0.025,
          color: 0xc99a4a,
          blending: THREE.AdditiveBlending,
        },
        {
          scale: 1.05,
          opacity: 0.015,
          color: 0xb98a3e,
          blending: THREE.AdditiveBlending,
        },
      ];

      glowLayers.forEach((layer, index) => {
        const glowMaterial = new THREE.MeshBasicMaterial({
          color: layer.color,
          transparent: true,
          opacity: layer.opacity,
          side: THREE.BackSide,
          blending: layer.blending,
          depthWrite: false, // Prevent z-fighting
          depthTest: false, // Always render on top
        });

        const glowMesh = new THREE.Mesh(child.geometry, glowMaterial);
        glowMesh.scale.set(layer.scale, layer.scale, layer.scale);

        // Add subtle position variation for more natural look
        const offset = (index + 1) * 0.001; // Very small offset
        glowMesh.position.set(
          child.position.x + (Math.random() - 0.5) * offset,
          child.position.y + (Math.random() - 0.5) * offset,
          child.position.z + (Math.random() - 0.5) * offset
        );

        glowMesh.rotation.copy(child.rotation);
        glowMesh.userData = {
          isGlowMesh: true,
          layerIndex: index,
          originalOpacity: layer.opacity,
        };

        child.add(glowMesh);
        books.userData.glowMeshes.push(glowMesh);
      });
    }
  });

  // Store reference for animation
  if (!window.glowingBooks) {
    window.glowingBooks = [];
  }
  window.glowingBooks.push(books);
}

// Add subtle glow effect specifically for cake
function addCakeGlowEffect(cake) {
  // Mark this object as processed to prevent infinite loops
  cake.userData = {
    glowProcessed: true,
    glowMeshes: [],
  };

  cake.traverse((child) => {
    if (
      child.isMesh &&
      child.material &&
      !child.userData.glowProcessed &&
      !child.userData.isGlowMesh
    ) {
      // Mark this child as processed
      child.userData = { glowProcessed: true };

      // Create very subtle, natural glow for cake
      const glowLayers = [
        {
          scale: 1.01,
          opacity: 0.02,
          color: 0xd9b878,
          blending: THREE.AdditiveBlending,
        },
        {
          scale: 1.02,
          opacity: 0.01,
          color: 0xc99a4a,
          blending: THREE.AdditiveBlending,
        },
      ];

      glowLayers.forEach((layer, index) => {
        const glowMaterial = new THREE.MeshBasicMaterial({
          color: layer.color,
          transparent: true,
          opacity: layer.opacity,
          side: THREE.BackSide,
          blending: layer.blending,
          depthWrite: false,
          depthTest: false,
        });

        const glowMesh = new THREE.Mesh(child.geometry, glowMaterial);
        glowMesh.scale.set(layer.scale, layer.scale, layer.scale);

        // Add subtle position variation for more natural look
        const offset = (index + 1) * 0.0005; // Even smaller offset for cake
        glowMesh.position.set(
          child.position.x + (Math.random() - 0.5) * offset,
          child.position.y + (Math.random() - 0.5) * offset,
          child.position.z + (Math.random() - 0.5) * offset
        );

        glowMesh.rotation.copy(child.rotation);
        glowMesh.userData = {
          isGlowMesh: true,
          layerIndex: index,
          originalOpacity: layer.opacity,
        };

        child.add(glowMesh);
        cake.userData.glowMeshes.push(glowMesh);
      });
    }
  });

  // Store reference for animation
  if (!window.glowingBooks) {
    window.glowingBooks = [];
  }
  window.glowingBooks.push(cake);
}

// Control glow visibility with smooth transitions
function setGlowVisibility(visible) {
  if (window.glowingBooks) {
    window.glowingBooks.forEach((books) => {
      if (books.userData && books.userData.glowMeshes) {
        books.userData.glowMeshes.forEach((glowMesh) => {
          // Animate opacity instead of toggling visibility
          const targetOpacity = visible ? glowMesh.userData.originalOpacity : 0;
          animateGlowOpacity(glowMesh, targetOpacity);
        });
      }
    });
  }
}

// Animate glow opacity smoothly
function animateGlowOpacity(glowMesh, targetOpacity, duration = 300) {
  if (!glowMesh.material) return;

  // Cancel any existing animation for this mesh
  if (glowMesh.userData.animationId) {
    cancelAnimationFrame(glowMesh.userData.animationId);
  }

  const startOpacity = glowMesh.material.opacity;
  const startTime = Date.now();

  function animate() {
    const elapsed = Date.now() - startTime;
    const progress = Math.min(elapsed / duration, 1);

    // Use easeInOutCubic for smooth transition
    const easeProgress =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    const currentOpacity =
      startOpacity + (targetOpacity - startOpacity) * easeProgress;
    glowMesh.material.opacity = currentOpacity;

    // Make sure the mesh is visible during animation
    glowMesh.visible = true;

    if (progress < 1) {
      glowMesh.userData.animationId = requestAnimationFrame(animate);
    } else {
      // Clear animation ID and hide mesh completely when opacity reaches 0
      glowMesh.userData.animationId = null;
      if (targetOpacity === 0) {
        glowMesh.visible = false;
      }
    }
  }

  animate();
}

// Animate the glowing books effect
function animateGlowingBooks() {
  if (window.glowingBooks) {
    window.glowingBooks.forEach((books) => {
      // The emissive glow effect is now handled by the material itself
      // No additional animation needed for constant glow
    });
  }
}

// Animate the sunlight beams effect
function animateSunlightBeams() {
  if (window.sunlightBeams) {
    window.sunlightBeams.forEach((sunlightGroup) => {
      sunlightGroup.children.forEach((beam) => {
        if (beam.userData && beam.material) {
          // Create a gentle periodic glow effect
          const time = Date.now() * 0.001; // Convert to seconds
          const glow =
            Math.sin(
              time * beam.userData.animationSpeed +
                beam.userData.animationOffset
            ) *
              0.3 +
            0.7; // Glow between 0.4 and 1.0 opacity

          // Update opacity with gentle glow effect
          beam.material.opacity = beam.userData.originalOpacity * glow;
        }
      });
    });
  }
}

function createWindow() {
  // Window asset is now added in addDecorativeAssets() when assets load
  // This function creates the basic window structure and sky pane

  // Optional sky-blue pane behind the window opening for a pleasant view
  // Sized to the window opening (z [-2.1, -1] x y [0.75, 3.3]) with a
  // hair of clearance so it no longer intersects the wall blocks.
  const skyPaneGeometry = new THREE.PlaneGeometry(1.08, 2.53);
  const skyPaneMaterial = new THREE.MeshLambertMaterial({
    color: 0x87ceeb,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  skyPaneMaterial.depthWrite = false;
  const skyPane = new THREE.Mesh(skyPaneGeometry, skyPaneMaterial);
  skyPane.userData.isRoomShell = true;
  skyPane.userData.noMirror = true; // sky/light effects don't reflect
  skyPane.renderOrder = 1;
  // Place slightly behind the left wall so it's visible through the opening
  skyPane.position.set(-5.32, 2.025, -1.55); // behind wall outer face x=-5.3
  skyPane.rotation.y = Math.PI / 2;
  room.add(skyPane);
}

function createSunlightBeams() {
  // Create a group to hold all sunlight beams
  const sunlightGroup = new THREE.Group();
  sunlightGroup.name = "sunlightBeams";
  sunlightGroup.userData.isRoomShell = true;
  sunlightGroup.userData.noMirror = true; // light beams don't reflect

  // Window position and dimensions (from createWindow function)
  const windowX = -5.15;
  const windowY = 2;
  const windowZ = -1.5;
  const windowWidth = 1.2;
  const windowHeight = 3;

  // Create streamlined beams - fewer, more focused
  const numBeams = 4; // Fewer beams for more natural look
  const beamLength = 1.9; // Shorter beams, ends stay inside the room
  const beamWidth = 0.03; // Much thinner for subtle effect
  const beamHeight = 0.05; // Shorter for more natural appearance

  for (let i = 0; i < numBeams; i++) {
    // Add natural variation to beam length
    const lengthVariation = 0.7 + Math.random() * 0.6; // 70% to 130% of base length
    const currentBeamLength = beamLength * lengthVariation;

    // Create beam geometry - a long, streamlined box
    const beamGeometry = new THREE.BoxGeometry(
      beamWidth,
      beamHeight,
      currentBeamLength
    );

    // Create beam material with softer, more natural sunlight
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: 0xfff8f0, // Softer, warmer sunlight color
      transparent: true,
      opacity: 0.1 + Math.random() * 0.15, // Much lower opacity for subtlety (0.1 to 0.25)
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending, // Normal blending for softer look
      depthWrite: false, // Prevent z-fighting
    });

    const beam = new THREE.Mesh(beamGeometry, beamMaterial);

    // Position beams to target the bed area
    const xOffset = (Math.random() - 0.5) * windowWidth * 0.6; // Focus on center of window
    const yOffset = (Math.random() - 0.5) * windowHeight * 0.4; // Focus on upper portion of window

    beam.position.set(
      windowX + 1.35, // Inside the room, clear of the left wall
      windowY + yOffset,
      windowZ + xOffset + 0.25
    );

    // Calculate angle to target the bed area
    // Bed is positioned around (-1.95, -1.75, -4.5) based on the code
    const bedX = -25;
    const bedY = -300;
    const bedZ = -20;

    // Calculate direction from window to bed
    const directionX = bedX - beam.position.x;
    const directionY = bedY - beam.position.y;
    const directionZ = bedZ - beam.position.z;

    // Calculate rotation angles to point toward bed with natural variation
    const yAngle = Math.atan2(directionX, directionZ) + 0.5 * 0.3; // Add slight horizontal variation
    const xAngle =
      -Math.atan2(
        directionY,
        Math.sqrt(directionX * directionX + directionZ * directionZ)
      ) -
      Math.PI / 5 +
      (Math.random() - 0.5) * 0.2; // Add slight vertical variation

    beam.rotation.set(xAngle, yAngle, 0); // Point toward bed with natural variation

    // Consistent scale for streamlined appearance
    beam.scale.set(1, 1, 1);

    // Store animation data for glow effect only
    beam.userData = {
      originalOpacity: beamMaterial.opacity,
      animationOffset: (i / numBeams) * Math.PI * 2, // Staggered phase for wave effect
      animationSpeed: 0.3, // Slower, more gentle animation
    };

    sunlightGroup.add(beam);
  }

  // Add the sunlight group to the room
  room.add(sunlightGroup);

  // Store reference for animation
  if (!window.sunlightBeams) {
    window.sunlightBeams = [];
  }
  window.sunlightBeams.push(sunlightGroup);

  console.log("Streamlined sunlight beams created successfully!");
}

// Animation loop
function animate() {
  animationId = requestAnimationFrame(animate);

  // Smooth camera angle interpolation
  cameraAngleX += (targetCameraAngleX - cameraAngleX) * 0.1;
  cameraAngleY += (targetCameraAngleY - cameraAngleY) * 0.1;

  // Smooth camera zoom
  cameraDistance += (targetCameraDistance - cameraDistance) * 0.1;

  // Update camera position
  updateCameraPosition();

  // Animate glowing books
  animateGlowingBooks();

  // Animate sunlight beams
  animateSunlightBeams();

  update3DMenuVisibility();

  // Smooth menu hover scale (instant 1 <-> 1.1 swaps read as glitching
  // when moving between neighbouring text items)
  mobileMenuButtons.forEach((button) => {
    const visual = button.userData.visual;
    if (!visual) return;
    const target = button === hoveredMenuMesh ? MENU_HOVER_SCALE_DESKTOP : 1;
    const next = visual.scale.x + (target - visual.scale.x) * 0.18;
    visual.scale.set(next, next, next);
  });

  if (++animateFrame % 30 === 0) ensureRoomHotspots();

  // Clickable objects glow: gentle idle pulse, stronger on hover
  const glowPulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.003);
  roomHotspotProxies.forEach((proxy) => {
    const strength = proxy === hoveredHotspot ? 0.32 + 0.18 * glowPulse : 0.05 + 0.05 * glowPulse;
    proxy.userData.glowMaterials.forEach((mat) => {
      mat.emissive.setRGB(strength, strength * 0.55, strength * 0.7);
    });
  });

  if (renderer && scene && camera) {
    renderer.render(scene, camera);
  } else {
    console.error("Renderer, scene, or camera not initialized!");
  }
}

// Handle window resize
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = isMobileMenuLayout() ? 82 : 75;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Update composer size if it exists
  if (composer) {
    composer.setSize(window.innerWidth, window.innerHeight);
  }

  // Handle mobile/desktop menu switching
  const modal = document.getElementById("navigation-modal");
  const mobileToggle = document.getElementById("mobile-menu-toggle");

  if (modal) modal.style.display = "none"; // Always hide regular modal
  if (!mobileMenuGroup) {
    createMobile3DMenu();
  }
  update3DMenuVisibility();
}

// Mobile bottom sheet: the handle is a real control. Tap toggles it,
// dragging up expands, dragging down collapses, and the sheet follows
// the finger so the pull feels connected. Starts expanded.
function setupMobileMenuSheet() {
  const menu = document.querySelector(".mobile-menu");
  const handle = document.querySelector(".mobile-menu-handle");
  if (!menu || !handle || handle.dataset.sheetReady) return;
  handle.dataset.sheetReady = "1";

  const title = handle.querySelector(".mobile-menu-title");
  const setCollapsed = (collapsed) => {
    menu.classList.toggle("is-collapsed", collapsed);
    handle.setAttribute("aria-expanded", String(!collapsed));
    handle.setAttribute("aria-label", collapsed ? "Expand menu" : "Collapse menu");
    // Collapsed, the sheet is just a reopen button: label it as one
    // instead of leaving only the site name on a cream pill.
    if (title) title.textContent = collapsed ? "open menu" : "sabrina do";
  };

  let startY = null;
  let dy = 0;
  // A drag that toggles the sheet also fires a click on some browsers,
  // which must not toggle it straight back. Suppress only that click:
  // a timestamp (not a sticky boolean) plus clearing on the next
  // pointerdown, so if no click follows the drag (common after a
  // touch drag / pointercancel) the next reopen tap is not swallowed.
  let suppressClickUntil = 0;

  handle.addEventListener("pointerdown", (e) => {
    startY = e.clientY;
    dy = 0;
    suppressClickUntil = 0;
    menu.classList.add("is-dragging");
    try {
      handle.setPointerCapture(e.pointerId);
    } catch (err) {
      /* capture is best-effort */
    }
  });

  handle.addEventListener("pointermove", (e) => {
    if (startY === null) return;
    dy = e.clientY - startY;
    // Follow the finger, clamped so it never flies off screen.
    const clamped = Math.max(-90, Math.min(140, dy));
    menu.style.transform = `translateY(${clamped}px)`;
  });

  const endDrag = () => {
    if (startY === null) return;
    menu.classList.remove("is-dragging");
    // Snap straight back to the anchored position; animating the
    // transform while the grid appears leaves the sheet floating.
    menu.style.transition = "none";
    menu.style.transform = "";
    void menu.offsetHeight;
    menu.style.transition = "";
    if (dy <= -36) {
      setCollapsed(false);
      suppressClickUntil = Date.now() + 400;
    } else if (dy >= 36) {
      setCollapsed(true);
      suppressClickUntil = Date.now() + 400;
    }
    startY = null;
    dy = 0;
  };
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  handle.addEventListener("click", () => {
    if (Date.now() < suppressClickUntil) {
      suppressClickUntil = 0;
      return;
    }
    setCollapsed(!menu.classList.contains("is-collapsed"));
  });
}

// Modal functionality
function initModal() {
  const modal = document.getElementById("navigation-modal");
  const navLinks = document.querySelectorAll(".nav-link");
  const contentSections = document.querySelectorAll(".content-section");
  const closeBtn = document.getElementById("close-modal");

  // Always create 3D menu (hidden on mobile by update3DMenuVisibility)
  createMobile3DMenu();

  // HTML mobile menu buttons trigger the same sections as the 3D titles
  document.querySelectorAll(".mobile-menu-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      showContentSection(btn.dataset.section);
    });
  });
  setupMobileMenuSheet();

  // Add hover functionality to hide/show glow
  if (modal) {
    modal.addEventListener("mouseenter", () => {
      setGlowVisibility(false); // Hide glow when hovering over menu
    });

    modal.addEventListener("mouseleave", () => {
      setGlowVisibility(true); // Show glow when not hovering over menu
    });
  }

  // Also add hover to individual nav links
  navLinks.forEach((link) => {
    link.addEventListener("mouseenter", () => {
      setGlowVisibility(false);
    });

    link.addEventListener("mouseleave", () => {
      setGlowVisibility(true);
    });
  });

  // Always hide regular modal and show 3D menu
  if (modal) {
    modal.style.display = "none"; // Always hide regular modal
  }

  // Handle navigation clicks
  navLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const targetId = link.getAttribute("href").substring(1);
      showContentSection(targetId);
    });
  });

  // Handle close button (if it exists)
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      hideAllContentSections();
    });
  }

  // Close modal when clicking outside
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        hideAllContentSections();
      }
    });
  }

  // Handle scrapbook modal click outside to close
  const scrapbookModal = document.querySelector(".scrapbook-modal");
  if (scrapbookModal) {
    scrapbookModal.addEventListener("click", (e) => {
      if (e.target === scrapbookModal) {
        // Small delay to prevent immediate closing during transition
        setTimeout(() => {
          hideAllContentSections();
        }, 100);
      }
    });
  }

  // Handle desktop modal click outside to close
  const desktopModal = document.querySelector(".desktop-modal");
  if (desktopModal) {
    desktopModal.addEventListener("click", (e) => {
      if (
        e.target === desktopModal ||
        e.target.classList.contains("close-instruction")
      ) {
        hideAllContentSections();
      }
    });
  }

  // Handle project folder clicks
  initProjectFolders();

  // Handle resume preview modal click outside to close
  const resumePreviewModal = document.querySelector(".resume-preview-modal");
  if (resumePreviewModal) {
    resumePreviewModal.addEventListener("click", (e) => {
      if (
        e.target === resumePreviewModal ||
        e.target.classList.contains("close-instruction")
      ) {
        hideAllContentSections();
      }
    });
  }

  // Handle education modal click outside to close
  const educationModal = document.querySelector(".education-modal");
  if (educationModal) {
    educationModal.addEventListener("click", (e) => {
      if (
        e.target === educationModal ||
        e.target.classList.contains("close-instruction")
      ) {
        hideAllContentSections();
      }
    });
  }

  // Handle contact modal click outside to close
  const contactModal = document.querySelector(".contact-modal");
  if (contactModal) {
    contactModal.addEventListener("click", (e) => {
      if (
        e.target === contactModal ||
        e.target.classList.contains("close-instruction")
      ) {
        hideAllContentSections();
      }
    });
  }

  // Universal click outside handler for all modals
  document.addEventListener("click", (e) => {
    // Check if any modal is active
    const activeModal = document.querySelector(".content-section.active");
    if (activeModal) {
      const modalContent = activeModal.querySelector(
        ".scrapbook-content, .desktop-window, .resume-preview-content, .education-content, .contact-content"
      );

      // If click is outside the modal content and not on a nav link
      if (
        modalContent &&
        !modalContent.contains(e.target) &&
        !e.target.closest(".nav-link") &&
        !e.target.closest(".mobile-menu")
      ) {
        hideAllContentSections();
      }
    }
  });
}

function showContentSection(sectionId) {
  // Hide all content sections
  hideAllContentSections();

  // Hide music player when modal opens
  hideMusicPlayer();

  // Prevent scrolling when modal opens
  preventBodyScroll();

  update3DMenuVisibility();

  // Small delay to ensure smooth transition
  setTimeout(() => {
    // Show the selected section
    const targetSection = document.getElementById(sectionId);
    if (targetSection) {
      targetSection.classList.add("active");

      // Special handling for experience section
      if (sectionId === "experience") {
        console.log(
          "Experience section opened - music player should be hidden"
        );
      }
    }

    update3DMenuVisibility();
  }, 50);
}

function hideAllContentSections() {
  const contentSections = document.querySelectorAll(".content-section");
  contentSections.forEach((section) => {
    if (section.classList.contains("active")) {
      // Add fade-out animation to the modal content first
      const modalContent = section.querySelector(
        ".scrapbook-content, .desktop-window, .briefcase-container, .education-content, .contact-content"
      );

      if (modalContent) {
        modalContent.style.animation =
          "modalFadeOut 0.3s cubic-bezier(0.4, 0, 0.2, 1)";
      }

      // Hide the backdrop immediately by removing active class and setting display
      section.classList.remove("active");
      section.style.display = "none";

      // Clear animation after it completes
      if (modalContent) {
        setTimeout(() => {
          modalContent.style.animation = "";
          section.style.display = ""; // Reset display property
        }, 300);
      } else {
        section.style.display = ""; // Reset display property immediately if no modal content
      }

      // Show music player when modal closes
      showMusicPlayer();

      // Re-enable scrolling when modal closes
      enableBodyScroll();
    }
  });
}

// Prevent scrolling when modals are open
function preventBodyScroll() {
  document.body.style.overflow = "hidden";
  document.body.style.position = "fixed";
  document.body.style.width = "100%";
  document.body.style.top = `-${window.scrollY}px`;
}

function enableBodyScroll() {
  const scrollY = document.body.style.top;
  document.body.style.overflow = "";
  document.body.style.position = "";
  document.body.style.width = "";
  document.body.style.top = "";
  if (scrollY) {
    window.scrollTo(0, parseInt(scrollY || "0") * -1);
  }
}

// Music player visibility functions
function hideMusicPlayer() {
  const musicPlayer = document.querySelector(".music-player");
  if (musicPlayer) {
    musicPlayer.style.display = "none";
  }
}

function showMusicPlayer() {
  const musicPlayer = document.querySelector(".music-player");
  if (musicPlayer) {
    musicPlayer.style.display = "block";
  }
}

// Audio player functionality
function initAudioPlayer() {
  const playPauseBtn = document.getElementById("play-pause");
  const progress = document.getElementById("progress");
  const currentTimeEl = document.getElementById("current-time");
  const durationEl = document.getElementById("duration");
  const volumeSlider = document.getElementById("volume");

  let isPlaying = false;

  playPauseBtn.addEventListener("click", () => {
    isPlaying = !isPlaying;
    const icon = playPauseBtn.querySelector("i");
    icon.className = isPlaying ? "fas fa-pause" : "fas fa-play";
  });

  volumeSlider.addEventListener("input", (e) => {
    // Volume control logic would go here
    console.log("Volume:", e.target.value);
  });
}

// Check if Three.js is loaded (give up after 5s and show the
// fallback page instead of polling forever on a dead CDN)
function waitForThreeJS(startedAt) {
  const start = startedAt || Date.now();
  if (typeof THREE !== "undefined") {
    console.log("Three.js loaded successfully!");
    try {
      init3D();
    } catch (e) {
      console.error("3D room failed to start:", e);
      showFallbackPage("3D room failed to start");
    }
  } else if (Date.now() - start > 5000) {
    console.error("Three.js did not load in time");
    showFallbackPage("Three.js failed to load");
  } else {
    setTimeout(() => waitForThreeJS(start), 100);
  }
}

// Initialize everything when page loads
document.addEventListener("DOMContentLoaded", () => {
  console.log("DOM loaded, initializing...");

  // Add loading class to body and prevent scrolling during loading
  // (unless the fallback page is already showing)
  if (!document.body.classList.contains("no-webgl")) {
    document.body.classList.add("loading");
    preventBodyScroll();
  }

  // Wait for Three.js to load
  waitForThreeJS();

  initModal();
  initAudioPlayer();
  initMusicPlayer();

  window.addEventListener("resize", onWindowResize);
});

// Spotify API Integration
class SpotifyMusicPlayer {
  constructor() {
    this.clientId = "b3629d1eb6a34dbd91aed2ef24c497f1"; // Replace with your Spotify Client ID
    // Use the exact origin so it works on localhost and GitHub Pages
    // Make sure to whitelist this exact value (including trailing slash) in Spotify Dashboard
    // Use specific redirect URI for GitHub Pages
    this.redirectUri = window.location.origin + "/";
    this.accessToken = null;
    this.currentTrack = null;
    this.audio = null;
    this.isPlaying = false;
    this.isExpanded = false;
    this.isLoggedIn = false;
    // Default track to auto-load after login
    // seasons — wave to earth (user-selected)
    this.defaultTrackId = "5VBjyOQzqlPNgdRPMM6prF";
    // Default 30-second track for non-logged in users
    // Using Spotify's preview API - this should work for most tracks
    this.defaultAudioUrl =
      "https://p.scdn.co/mp3-preview/5VBjyOQzqlPNgdRPMM6prF?cid=b3629d1eb6a34dbd91aed2ef24c497f1";

    // Email whitelist for search functionality
    this.searchWhitelist = [
      "sabpdo@mit.edu",
      "norapan99@hotmail.com",
      "sabpdo@icloud.com",
      // Add more emails here as needed
    ];
    this.userEmail = null;
    this.hasSearchAccess = false;
    this.restrictedInterfaceShown = false;
    this.embedHidingInterval = null;

    this.initializeElements();
    this.setupEventListeners();
    this.initializeDefaultMusic();
    this.setupResponsiveHandling();
  }

  initializeElements() {
    this.musicToggle = document.getElementById("music-toggle");
    this.musicContent = document.getElementById("music-content");
    console.log("Music toggle found:", this.musicToggle);
    console.log("Music content found:", this.musicContent);
    this.musicTitle = document.querySelector(".music-title");
    this.spotifyLogin = document.getElementById("spotify-login");
    this.musicPlayerContent = document.getElementById("music-player-content");
    this.spotifyLoginBtn = document.getElementById("spotify-login-btn");
    this.searchInput = document.getElementById("search-input");
    this.searchBtn = document.getElementById("search-btn");
    this.searchResults = document.getElementById("search-results");
    this.resultsList = document.getElementById("results-list");
    this.trackTitle = document.getElementById("track-title");
    this.trackArtist = document.getElementById("track-artist");
    this.albumArt = document.getElementById("album-art");
    this.playPauseBtn = document.getElementById("play-pause");
    this.rewindBtn = document.getElementById("rewind");
    this.forwardBtn = document.getElementById("forward");
    this.volumeSlider = document.getElementById("volume");
    this.progressBar = document.getElementById("progress");
    this.currentTimeSpan = document.getElementById("current-time");
    this.durationSpan = document.getElementById("duration");
  }

  setupEventListeners() {
    // Toggle music player
    this.musicToggle.addEventListener("click", (e) => {
      console.log("Music toggle clicked!");
      e.stopPropagation();
      this.toggleExpanded();
    });

    // Prevent scrolling within music modal
    this.musicContent.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      },
      { passive: false }
    );

    this.musicContent.addEventListener(
      "touchmove",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      },
      { passive: false }
    );

    this.musicContent.addEventListener(
      "scroll",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
      },
      { passive: false }
    );

    // Toggle music player when clicking "Now Playing" text
    this.musicTitle.addEventListener("click", (e) => {
      console.log("Now Playing clicked!");
      e.stopPropagation();
      this.toggleExpanded();
    });

    // Make "Now Playing" text look clickable
    this.musicTitle.style.cursor = "pointer";
    this.musicTitle.style.userSelect = "none";

    // Spotify login
    this.spotifyLoginBtn.addEventListener("click", () => {
      this.loginToSpotify();
    });

    // Search functionality
    this.searchBtn.addEventListener("click", () => {
      this.searchTracks();
    });

    this.searchInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        this.searchTracks();
      }
    });

    // Music controls
    this.playPauseBtn.addEventListener("click", () => {
      this.togglePlayPause();
    });

    this.rewindBtn.addEventListener("click", () => {
      this.previousTrack();
    });

    this.forwardBtn.addEventListener("click", () => {
      this.nextTrack();
    });

    // Volume control
    this.volumeSlider.addEventListener("input", (e) => {
      this.setVolume(e.target.value);
    });

    // Progress bar
    this.progressBar.addEventListener("click", (e) => {
      this.seekTo(e);
    });

    // Check for access token in URL
    this.checkForAccessToken();
  }

  toggleExpanded() {
    console.log("Toggle expanded called, current state:", this.isExpanded);
    console.log("Music content element:", this.musicContent);
    this.isExpanded = !this.isExpanded;

    if (this.isExpanded) {
      this.musicContent.classList.add("show");
      this.musicToggle.innerHTML = '<i class="fas fa-chevron-up"></i>';
      console.log("Music player expanded");

      // Show the default embed when expanding
      this.showDefaultEmbed();
    } else {
      this.musicContent.classList.remove("show");
      this.musicToggle.innerHTML = '<i class="fas fa-music"></i>';
      console.log("Music player collapsed");
    }
  }

  initializeDefaultMusic() {
    // Check if screen is small (mobile or tablet)
    const isSmallScreen =
      window.innerWidth <= 768 ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent
      );

    if (isSmallScreen) {
      // Start closed on small screens
      this.isExpanded = false;
      this.musicContent.classList.remove("show");
      this.musicToggle.innerHTML = '<i class="fas fa-music"></i>';
    } else {
      // Start expanded on larger screens
      this.isExpanded = true;
      this.musicContent.classList.add("show");
      this.musicToggle.innerHTML = '<i class="fas fa-chevron-up"></i>';
    }

    // Always create the embed, but only show it if expanded
    this.createDefaultEmbed();
    if (this.isExpanded) {
      this.showDefaultEmbed();
    }
  }

  playDefaultTrack() {
    // Update track display for default track
    this.trackTitle.textContent = "seasons";
    this.trackArtist.textContent = "wave to earth";
    this.updateHeaderNowPlaying("seasons");

    // Show Spotify embed for the 30-second preview
    this.showDefaultEmbed();
  }

  createDefaultEmbed() {
    // Don't create embed for restricted users
    if (this.restrictedInterfaceShown) {
      console.log("Skipping createDefaultEmbed for restricted user");
      return;
    }

    // Create or update an iframe embed for the default track
    let embed = document.getElementById("spotify-default-embed");
    if (!embed) {
      embed = document.createElement("iframe");
      embed.id = "spotify-default-embed";
      embed.setAttribute("data-testid", "embed-iframe");
      embed.style.borderRadius = "12px";
      embed.height = "152";
      embed.frameBorder = "0";
      embed.allowFullscreen = true;
      embed.allow =
        "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      embed.loading = "lazy";
      // Insert in the music content area
      this.musicContent.appendChild(embed);
    }

    // Set responsive width
    this.setEmbedResponsiveWidth(embed);
    embed.src = `https://open.spotify.com/embed/track/${this.defaultTrackId}?utm_source=generator`;
  }

  showDefaultEmbed() {
    // Don't show embed for restricted users
    if (this.restrictedInterfaceShown) {
      console.log("Skipping showDefaultEmbed for restricted user");
      return;
    }

    // Only show embed if music player is expanded
    if (!this.isExpanded) {
      console.log("Music player is closed, not showing embed");
      return;
    }

    // Ensure embed exists
    this.createDefaultEmbed();

    // Hide the custom music player and original login section
    this.musicPlayerContent.style.display = "none";
    this.spotifyLogin.style.display = "none";

    // Create a compact login button directly below the embed
    this.createCompactLoginButton();
  }

  createCompactLoginButton() {
    // Remove any existing compact login button
    const existingBtn = document.getElementById("compact-login-btn");
    if (existingBtn) {
      existingBtn.remove();
    }

    // Create a new compact login button
    const loginBtn = document.createElement("button");
    loginBtn.id = "compact-login-btn";
    loginBtn.innerHTML = '<i class="fab fa-spotify"></i> Login to Spotify';
    loginBtn.style.background = "rgba(255, 255, 255, 0.9)";
    loginBtn.style.color = "#c46b87";
    loginBtn.style.border = "none";
    loginBtn.style.borderRadius = "20px";
    loginBtn.style.padding = "8px 16px";
    loginBtn.style.fontWeight = "600";
    loginBtn.style.fontSize = "13px";
    loginBtn.style.cursor = "pointer";
    loginBtn.style.transition = "all 0.3s ease";
    loginBtn.style.boxShadow = "0 2px 8px rgba(196, 107, 135, 0.2)";
    loginBtn.style.margin = "10px auto";
    loginBtn.style.display = "block";

    // Add hover effects
    loginBtn.addEventListener("mouseenter", () => {
      loginBtn.style.background = "white";
      loginBtn.style.color = "#a8466d";
      loginBtn.style.transform = "translateY(-2px)";
      loginBtn.style.boxShadow = "0 4px 12px rgba(196, 107, 135, 0.3)";
    });

    loginBtn.addEventListener("mouseleave", () => {
      loginBtn.style.background = "rgba(255, 255, 255, 0.9)";
      loginBtn.style.color = "#c46b87";
      loginBtn.style.transform = "translateY(0)";
      loginBtn.style.boxShadow = "0 2px 8px rgba(196, 107, 135, 0.2)";
    });

    // Add click handler
    loginBtn.addEventListener("click", () => {
      this.loginToSpotify();
    });

    // Insert the button right after the embed
    const embed = document.getElementById("spotify-default-embed");
    if (embed && embed.parentNode) {
      embed.parentNode.insertBefore(loginBtn, embed.nextSibling);
    }
  }

  setEmbedResponsiveWidth(embed) {
    const isSmallScreen = window.innerWidth <= 768;
    const isVerySmallScreen = window.innerWidth <= 480;

    if (isVerySmallScreen) {
      // On very small screens, use full width but smaller height
      embed.width = "100%";
      embed.style.width = "100%";
      embed.style.maxWidth = "100%";
      embed.height = "140";
    } else if (isSmallScreen) {
      // On small screens, use full width for better mobile experience
      embed.width = "100%";
      embed.style.width = "100%";
      embed.style.maxWidth = "100%";
    } else {
      // On large screens, use full width
      embed.width = "100%";
      embed.style.width = "100%";
      embed.style.maxWidth = "100%";
    }
  }

  setupResponsiveHandling() {
    // Handle window resize and orientation changes
    window.addEventListener("resize", () => {
      const isMobile =
        window.innerWidth <= 768 ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent
        );

      // Check if screen width is small (less than 1024px)
      const isSmallWidth = window.innerWidth < 1024;

      // Update embed width on resize
      const defaultEmbed = document.getElementById("spotify-default-embed");
      if (defaultEmbed) {
        this.setEmbedResponsiveWidth(defaultEmbed);
      }

      const searchEmbed = document.getElementById("spotify-embed");
      if (searchEmbed) {
        this.setEmbedResponsiveWidth(searchEmbed);
      }

      if ((isMobile || isSmallWidth) && this.isExpanded) {
        // If switching to mobile or small width screen and music player is open, close it
        this.toggleExpanded();
      }
    });
  }

  async loginToSpotify() {
    const scopes =
      "user-read-private user-read-email user-top-read user-read-recently-played";

    // PKCE: generate verifier and challenge
    const codeVerifier = this.generateCodeVerifier();
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);
    sessionStorage.setItem("spotify_code_verifier", codeVerifier);

    const params = new URLSearchParams({
      client_id: this.clientId,
      response_type: "code",
      redirect_uri: this.redirectUri,
      scope: scopes,
      code_challenge_method: "S256",
      code_challenge: codeChallenge,
    });

    window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  async checkForAccessToken() {
    // First: handle PKCE code in query string
    const searchParams = new URLSearchParams(window.location.search);
    const code = searchParams.get("code");
    if (code) {
      try {
        await this.exchangeCodeForToken(code);
        // showMusicPlayer() is now called inside exchangeCodeForToken()
        // Clean URL
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        );
        return;
      } catch (e) {
        console.error("PKCE token exchange failed:", e);
      }
    }

    // Fallback: legacy implicit flow hash fragment (if previously used)
    const hash = window.location.hash;
    const params = new URLSearchParams(hash.substring(1));
    const token = params.get("access_token");
    if (token) {
      this.accessToken = token;
      // Get user email first, then show music player
      await this.getUserEmail();
      this.showMusicPlayer();
      window.history.replaceState({}, document.title, window.location.pathname);
    } else {
      // No access token found, show login interface
      this.showLoginInterface();
    }
  }

  showLoginInterface() {
    this.isLoggedIn = false;
    this.spotifyLogin.style.display = "block";
    this.musicPlayerContent.style.display = "none";

    // Reset login styling to default
    this.spotifyLogin.style.padding = "";
    this.spotifyLogin.style.textAlign = "";
    this.spotifyLogin.style.background = "";
    this.spotifyLogin.style.borderRadius = "";
    this.spotifyLogin.style.marginTop = "";
    this.spotifyLogin.style.border = "";
    this.spotifyLogin.style.boxShadow = "";

    // Reset button styling to pink theme
    const loginBtn = this.spotifyLogin.querySelector("button");
    if (loginBtn) {
      loginBtn.style.background = "#c46b87";
      loginBtn.style.color = "white";
      loginBtn.style.border = "none";
      loginBtn.style.borderRadius = "25px";
      loginBtn.style.padding = "12px 24px";
      loginBtn.style.fontWeight = "600";
      loginBtn.style.fontSize = "14px";
      loginBtn.style.cursor = "pointer";
      loginBtn.style.transition = "all 0.3s ease";
      loginBtn.style.boxShadow = "0 2px 8px rgba(196, 107, 135, 0.3)";
      loginBtn.style.margin = "10px auto";
      loginBtn.style.display = "block";
    }

    // Show the default embed with the pink login button
    this.showDefaultEmbed();
  }

  async exchangeCodeForToken(code) {
    const verifier = sessionStorage.getItem("spotify_code_verifier");
    if (!verifier)
      throw new Error("Missing PKCE code_verifier in sessionStorage");

    const body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: this.redirectUri,
      code_verifier: verifier,
    });

    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error_description || JSON.stringify(data));
    }

    this.accessToken = data.access_token;

    // Get user's email to check whitelist
    await this.getUserEmail();

    // Now show the music player with proper access control
    this.showMusicPlayer();
  }

  async getUserEmail() {
    try {
      console.log(
        "Getting user email with token:",
        this.accessToken ? "present" : "missing"
      );
      const response = await fetch("https://api.spotify.com/v1/me", {
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
        },
      });

      console.log("User email response status:", response.status);

      if (response.ok) {
        const userData = await response.json();
        this.userEmail = userData.email;
        this.hasSearchAccess = this.searchWhitelist.includes(this.userEmail);
        console.log("User email:", this.userEmail);
        console.log("Whitelist:", this.searchWhitelist);
        console.log("Has search access:", this.hasSearchAccess);
      } else if (response.status === 403) {
        console.log(
          "403 Forbidden - Email access not available, defaulting to restricted access"
        );
        // 403 means we don't have permission to access email - default to restricted
        this.userEmail = null;
        this.hasSearchAccess = false;

        // Force show restricted interface immediately
        this.forceShowRestrictedInterface();
      } else {
        console.error("Failed to get user email, status:", response.status);
        // For other errors, assume no access for security
        this.userEmail = null;
        this.hasSearchAccess = false;
        console.log(
          "Cannot verify user email - denying search access for security"
        );
      }
    } catch (error) {
      console.error("Error getting user email:", error);
      this.userEmail = null;
      this.hasSearchAccess = false;
      console.log(
        "Error fetching user email - denying search access for security"
      );
    }
  }

  generateCodeVerifier() {
    const array = new Uint8Array(32);
    window.crypto.getRandomValues(array);
    return btoa(String.fromCharCode.apply(null, Array.from(array)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  async generateCodeChallenge(verifier) {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const digest = await window.crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(digest);
    let str = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      str += String.fromCharCode(bytes[i]);
    }
    return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  showMusicPlayer() {
    this.isLoggedIn = true;
    this.spotifyLogin.style.display = "none";
    this.musicPlayerContent.style.display = "block";

    // Apply search access control and show/hide appropriate UI
    this.toggleSearchVisibility();

    this.updateHeaderNowPlaying();
    // Auto-load a default song if none selected yet (only for whitelisted users)
    if (
      this.hasSearchAccess &&
      !this.currentTrack &&
      this.accessToken &&
      this.defaultTrackId
    ) {
      this.playTrack(this.defaultTrackId);
    }
  }

  toggleSearchVisibility() {
    console.log(
      "toggleSearchVisibility called - hasSearchAccess:",
      this.hasSearchAccess
    );
    console.log("User email:", this.userEmail);
    console.log("Restricted interface shown:", this.restrictedInterfaceShown);

    // If restricted interface was already shown due to 403 error, don't override it
    if (this.restrictedInterfaceShown) {
      console.log("Restricted interface already shown, skipping toggle");
      return;
    }

    const searchContainer = document.querySelector(".search-container");
    const searchResults = document.getElementById("search-results");

    if (this.hasSearchAccess) {
      console.log("Showing full access interface");
      // Show search functionality and custom player
      if (searchContainer) {
        searchContainer.style.display = "flex";
        searchContainer.style.visibility = "visible";
      }
      if (searchResults) searchResults.style.display = "none";

      // Show custom player elements
      this.toggleCustomPlayerVisibility(true);

      // Remove any logout button if it exists
      this.removeLogoutButton();

      // Remove the default embed for whitelisted users
      this.removeDefaultEmbed();
    } else {
      console.log("Showing restricted access interface");
      // Hide search functionality and show restricted access interface
      if (searchContainer) {
        searchContainer.style.display = "none";
      }
      if (searchResults) {
        searchResults.style.display = "block";
        searchResults.innerHTML = `
          <div class="whitelist-message">
            <i class="fas fa-lock"></i>
            <h4>Search Access Restricted</h4>
            <p>Search functionality is currently limited to whitelisted users.</p>
            <p>Contact <a href="mailto:sabpdo@mit.edu">sabpdo@mit.edu</a> for access.</p>
            <button class="logout-btn" onclick="musicPlayer.logout()">
              <i class="fas fa-sign-out-alt"></i>
              Logout
            </button>
          </div>
        `;
      }

      // Hide custom player elements and default embed for restricted users
      this.toggleCustomPlayerVisibility(false);
      this.hideDefaultEmbed();
    }
  }

  removeDefaultEmbed() {
    const embed = document.getElementById("spotify-default-embed");
    if (embed && embed.parentNode) {
      embed.parentNode.removeChild(embed);
    }

    // Remove the compact login button
    const compactBtn = document.getElementById("compact-login-btn");
    if (compactBtn && compactBtn.parentNode) {
      compactBtn.parentNode.removeChild(compactBtn);
    }

    // Show custom UI again when embed is removed
    this.toggleCustomPlayerVisibility(true);
  }

  logout() {
    // Clear access token and user data
    this.accessToken = null;
    this.userEmail = null;
    this.hasSearchAccess = false;
    this.isLoggedIn = false;
    this.currentTrack = null;

    // Reset restricted interface state
    this.restrictedInterfaceShown = false;

    // Stop any playing audio
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }

    // Clear the embed hiding interval
    if (this.embedHidingInterval) {
      clearInterval(this.embedHidingInterval);
      this.embedHidingInterval = null;
    }

    // Clear any restricted message
    const searchResults = document.getElementById("search-results");
    if (searchResults) {
      searchResults.style.display = "none";
      searchResults.innerHTML = "";
    }

    // Restore page scrolling
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    document.body.classList.remove("restricted-scroll-lock");
    document.documentElement.classList.remove("restricted-scroll-lock");

    // Reset UI to login state
    this.showLoginInterface();

    // Clear any stored tokens
    sessionStorage.removeItem("spotify_code_verifier");

    console.log("User logged out - elements restored for login");
  }

  removeLogoutButton() {
    const logoutBtn = document.querySelector(".logout-btn");
    if (logoutBtn && logoutBtn.parentNode) {
      logoutBtn.parentNode.removeChild(logoutBtn);
    }
  }

  hideDefaultEmbed() {
    // Hide the default Spotify embed (correct ID) with multiple methods
    const defaultEmbed = document.getElementById("spotify-default-embed");
    if (defaultEmbed) {
      defaultEmbed.style.display = "none !important";
      defaultEmbed.style.visibility = "hidden";
      defaultEmbed.style.opacity = "0";
      defaultEmbed.style.height = "0";
      defaultEmbed.style.width = "0";
      defaultEmbed.style.overflow = "hidden";
      defaultEmbed.style.pointerEvents = "none";
      defaultEmbed.setAttribute("hidden", "true");
      console.log("Default embed hidden for unauthorized user");
    }

    // Also check for the old ID just in case
    const oldDefaultEmbed = document.getElementById("default-embed");
    if (oldDefaultEmbed) {
      oldDefaultEmbed.style.display = "none !important";
      oldDefaultEmbed.style.visibility = "hidden";
      oldDefaultEmbed.style.opacity = "0";
      oldDefaultEmbed.style.height = "0";
      oldDefaultEmbed.style.width = "0";
      oldDefaultEmbed.setAttribute("hidden", "true");
      console.log("Old default embed hidden for unauthorized user");
    }

    // Hide any iframe elements that might be Spotify embeds
    const iframes = document.querySelectorAll("iframe");
    iframes.forEach((iframe) => {
      if (iframe.src && iframe.src.includes("spotify")) {
        iframe.style.display = "none !important";
        iframe.style.visibility = "hidden";
        iframe.style.opacity = "0";
        iframe.style.height = "0";
        iframe.style.width = "0";
        iframe.style.overflow = "hidden";
        iframe.style.pointerEvents = "none";
        iframe.setAttribute("hidden", "true");
        console.log("Spotify iframe hidden for unauthorized user");
      }
    });

    // Hide any elements with spotify-related classes
    const spotifyElements = document.querySelectorAll(
      "[class*='spotify'], [id*='spotify']"
    );
    spotifyElements.forEach((element) => {
      if (element.id !== "search-results") {
        // Don't hide our restricted message
        element.style.display = "none !important";
        element.style.visibility = "hidden";
        element.style.opacity = "0";
        element.style.height = "0";
        element.style.width = "0";
        element.style.overflow = "hidden";
        element.style.pointerEvents = "none";
        element.setAttribute("hidden", "true");
        console.log(
          "Spotify element hidden for unauthorized user:",
          element.id || element.className
        );
      }
    });
  }

  hideLoginButton() {
    // Hide the compact login button
    const compactLoginBtn = document.getElementById("compact-login-btn");
    if (compactLoginBtn) {
      compactLoginBtn.style.display = "none";
      console.log("Login button hidden for unauthorized user");
    }

    // Also hide the main login interface
    if (this.spotifyLogin) {
      this.spotifyLogin.style.display = "none";
      console.log("Main login interface hidden for unauthorized user");
    }
  }

  startEmbedHidingCheck() {
    // Clear any existing interval
    if (this.embedHidingInterval) {
      clearInterval(this.embedHidingInterval);
    }

    // Check every 500ms to ensure embed stays hidden
    this.embedHidingInterval = setInterval(() => {
      if (this.restrictedInterfaceShown) {
        this.hideDefaultEmbed();
        this.aggressivelyRemoveSpotifyElements();
      } else {
        // Clear the interval if user is no longer restricted
        clearInterval(this.embedHidingInterval);
        this.embedHidingInterval = null;
      }
    }, 500);
  }

  aggressivelyRemoveSpotifyElements() {
    // Actually remove Spotify elements from DOM for restricted users
    const spotifyElements = document.querySelectorAll(
      "[class*='spotify'], [id*='spotify'], iframe[src*='spotify']"
    );
    spotifyElements.forEach((element) => {
      if (element.id !== "search-results") {
        // Don't remove our restricted message
        if (element.parentNode) {
          element.parentNode.removeChild(element);
          console.log(
            "Spotify element removed from DOM:",
            element.id || element.className
          );
        }
      }
    });
  }

  forceShowRestrictedInterface() {
    console.log("Force showing restricted interface for 403 error");
    this.restrictedInterfaceShown = true;

    // Prevent page scrolling when restricted interface is shown
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.classList.add("restricted-scroll-lock");
    document.documentElement.classList.add("restricted-scroll-lock");

    // Hide search container
    const searchContainer = document.querySelector(".search-container");
    console.log("Search container found:", !!searchContainer);
    if (searchContainer) {
      searchContainer.style.display = "none";
      console.log("Search container hidden");
    }

    // Show search results with restricted message
    let searchResults = document.getElementById("search-results");
    console.log("Search results element found:", !!searchResults);

    // If search-results doesn't exist, create it
    if (!searchResults) {
      console.log("Creating search-results element");
      const musicContent = document.getElementById("music-content");
      if (musicContent) {
        searchResults = document.createElement("div");
        searchResults.id = "search-results";
        searchResults.style.display = "block";
        searchResults.style.visibility = "visible";
        searchResults.style.position = "relative";
        searchResults.style.zIndex = "1000";
        musicContent.appendChild(searchResults);
        console.log(
          "Search results element created and added to music content"
        );
      }
    }

    if (searchResults) {
      searchResults.style.display = "block";
      searchResults.style.visibility = "visible";
      searchResults.style.position = "relative";
      searchResults.style.zIndex = "1000";
      searchResults.style.overflow = "hidden";
      searchResults.style.maxHeight = "100vh";
      searchResults.style.padding = "20px";
      searchResults.innerHTML = `
        <div class="whitelist-message" style="
          background: linear-gradient(135deg, #fff 0%, #f8f9fa 100%);
          padding: 20px;
          border-radius: 12px;
          box-shadow: 0 4px 20px rgba(0,0,0,0.1);
          border: 1px solid #e9ecef;
          text-align: center;
          max-width: 350px;
          margin: 0 auto;
          overflow: hidden;
          position: relative;
        ">
          <div style="margin-bottom: 20px;">
            <i class="fas fa-lock" style="font-size: 48px; color: #c46b87; margin-bottom: 16px; display: block; opacity: 0.8;"></i>
            <h4 style="color: #2d3748; font-size: 18px; margin-bottom: 12px; font-weight: 700; letter-spacing: -0.025em;">Search Access Restricted</h4>
            <p style="color: #4a5568; margin: 8px 0; line-height: 1.6; font-size: 14px;">Search functionality is currently limited to whitelisted users.</p>
            <p style="color: #4a5568; margin: 8px 0; line-height: 1.6; font-size: 14px;">Contact <a href="mailto:sabpdo@mit.edu" style="color: #c46b87; text-decoration: none; font-weight: 600; border-bottom: 1px solid transparent; transition: all 0.2s ease;" onmouseover="this.style.borderBottomColor='#c46b87'" onmouseout="this.style.borderBottomColor='transparent'">sabpdo@mit.edu</a> for access.</p>
          </div>
          <button class="logout-btn" onclick="musicPlayer.logout()" style="
            background: linear-gradient(135deg, #c46b87 0%, #a8466d 100%);
            color: white;
            border: none;
            border-radius: 8px;
            padding: 12px 24px;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s ease;
            margin-top: 16px;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 2px 8px rgba(196, 107, 135, 0.3);
            letter-spacing: 0.025em;
          " onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(196, 107, 135, 0.4)'" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 2px 8px rgba(196, 107, 135, 0.3)'">
            <i class="fas fa-sign-out-alt" style="font-size: 12px;"></i>
            Logout
          </button>
        </div>
      `;
      console.log("Restricted message HTML set with inline styles");
    } else {
      console.error("Could not create or find search results element!");
    }

    // Hide custom player elements and default embed for unauthorized users
    this.toggleCustomPlayerVisibility(false);
    this.hideDefaultEmbed();

    // Hide the login button for unauthorized users
    this.hideLoginButton();

    // Set up periodic check to ensure embed stays hidden
    this.startEmbedHidingCheck();
  }

  async searchTracks() {
    const query = this.searchInput.value.trim();
    if (!query || !this.isLoggedIn || !this.accessToken) return;

    // Check if user has search access
    if (!this.hasSearchAccess) {
      console.log("Search access denied for user:", this.userEmail);
      return;
    }

    try {
      const response = await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(
          query
        )}&type=track&limit=10`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      const data = await response.json();
      this.displaySearchResults(data.tracks.items);
    } catch (error) {
      console.error("Search error:", error);
    }
  }

  displaySearchResults(tracks) {
    this.resultsList.innerHTML = "";
    this.searchResults.style.display = "block";

    tracks.forEach((track) => {
      const resultItem = document.createElement("div");
      resultItem.className = "result-item";
      resultItem.innerHTML = `
        <img src="${
          track.album.images[0]?.url || ""
        }" alt="Album Art" onerror="this.style.display='none'">
        <div class="result-info">
          <div class="result-title">${track.name}</div>
          <div class="result-artist">${track.artists[0].name}</div>
        </div>
        <button class="play-preview" onclick="musicPlayer.playTrackFromSearch('${
          track.id
        }')">
          <i class="fas fa-play"></i>
        </button>
      `;
      this.resultsList.appendChild(resultItem);
    });
  }

  async playTrack(trackId) {
    if (!this.isLoggedIn || !this.accessToken) {
      console.log("User not logged in, cannot play track");
      return;
    }

    try {
      const response = await fetch(
        `https://api.spotify.com/v1/tracks/${trackId}`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      const track = await response.json();
      this.currentTrack = track;
      this.updateTrackDisplay();

      // Play preview if available
      if (track.preview_url) {
        this.playPreview(track.preview_url);
        this.removeEmbedIfAny();
      } else {
        // Fallback: show Spotify embed widget for full track
        this.showEmbed(track.id);
      }
    } catch (error) {
      console.error("Track fetch error:", error);
    }
  }

  async playTrackFromSearch(trackId) {
    if (!this.isLoggedIn || !this.accessToken) {
      console.log("User not logged in, cannot play track");
      return;
    }

    try {
      const response = await fetch(
        `https://api.spotify.com/v1/tracks/${trackId}`,
        {
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
          },
        }
      );

      const track = await response.json();
      this.currentTrack = track;
      this.updateTrackDisplay();

      // Play preview if available - force autoplay for search results
      if (track.preview_url) {
        this.playPreviewFromSearch(track.preview_url);
        this.removeEmbedIfAny();
      } else {
        // Fallback: show Spotify embed widget for full track
        this.showEmbed(track.id);
      }
    } catch (error) {
      console.error("Track fetch error:", error);
    }
  }

  playPreview(previewUrl) {
    if (this.audio) {
      this.audio.pause();
    }

    this.audio = new Audio(previewUrl);
    this.audio.volume = this.volumeSlider.value / 100;

    this.audio.addEventListener("loadedmetadata", () => {
      this.durationSpan.textContent = this.formatTime(this.audio.duration);
    });

    this.audio.addEventListener("timeupdate", () => {
      this.updateProgress();
    });

    this.audio.addEventListener("ended", () => {
      this.isPlaying = false;
      this.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
    });

    // Autoplay the preview
    this.audio
      .play()
      .then(() => {
        // Autoplay succeeded
        this.isPlaying = true;
        this.playPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
      })
      .catch((error) => {
        console.log("Autoplay prevented:", error);
        // If autoplay fails, just update the UI to show it's ready to play
        this.isPlaying = false;
        this.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
      });
  }

  playPreviewFromSearch(previewUrl) {
    if (this.audio) {
      this.audio.pause();
    }

    this.audio = new Audio(previewUrl);
    this.audio.volume = this.volumeSlider.value / 100;

    this.audio.addEventListener("loadedmetadata", () => {
      this.durationSpan.textContent = this.formatTime(this.audio.duration);
    });

    this.audio.addEventListener("timeupdate", () => {
      this.updateProgress();
    });

    this.audio.addEventListener("ended", () => {
      this.isPlaying = false;
      this.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
    });

    // More aggressive autoplay for search results
    this.audio.load(); // Ensure audio is loaded

    // Try multiple autoplay strategies
    const tryPlay = () => {
      this.audio
        .play()
        .then(() => {
          console.log("Autoplay succeeded for search result");
          this.isPlaying = true;
          this.playPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
        })
        .catch((error) => {
          console.log(
            "Autoplay failed, trying user interaction approach:",
            error
          );
          // If autoplay fails, show play button and wait for user click
          this.isPlaying = false;
          this.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';

          // Add a one-time click listener to the play button
          const playBtn = this.playPauseBtn;
          const playOnce = () => {
            this.audio.play().then(() => {
              this.isPlaying = true;
              this.playPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
            });
            playBtn.removeEventListener("click", playOnce);
          };
          playBtn.addEventListener("click", playOnce);
        });
    };

    // Try immediately
    tryPlay();
  }

  updateTrackDisplay() {
    if (!this.currentTrack) return;

    this.trackTitle.textContent = this.currentTrack.name;
    this.trackArtist.textContent = this.currentTrack.artists[0].name;
    this.updateHeaderNowPlaying(this.currentTrack.name);

    const albumImage = this.albumArt.querySelector("img");
    if (albumImage) {
      albumImage.src = this.currentTrack.album.images[0]?.url || "";
    } else {
      this.albumArt.innerHTML = `<img src="${
        this.currentTrack.album.images[0]?.url || ""
      }" alt="Album Art" onerror="this.innerHTML='🎵'">`;
    }
  }

  updateHeaderNowPlaying(trackName) {
    if (!this.musicTitle) return;
    if (trackName && trackName.trim().length > 0) {
      this.musicTitle.textContent = `Now Playing — ${trackName}`;
    } else {
      this.musicTitle.textContent = "Now Playing";
    }
  }

  showEmbed(trackId) {
    // Create or update an iframe embed for the track
    let embed = document.getElementById("spotify-embed");
    if (!embed) {
      embed = document.createElement("iframe");
      embed.id = "spotify-embed";
      embed.setAttribute("data-testid", "embed-iframe");
      embed.style.borderRadius = "12px";
      embed.height = "152"; // compact height
      embed.frameBorder = "0";
      embed.allow =
        "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      embed.loading = "lazy";
      // Insert near the top of the player content
      this.musicPlayerContent.prepend(embed);
    }

    // Set responsive width
    this.setEmbedResponsiveWidth(embed);
    embed.src = `https://open.spotify.com/embed/track/${trackId}?utm_source=generator`;

    // Hide custom UI to avoid double UI
    this.toggleCustomPlayerVisibility(false);
  }

  removeEmbedIfAny() {
    const embed = document.getElementById("spotify-embed");
    if (embed && embed.parentNode) {
      embed.parentNode.removeChild(embed);
    }
    // Show custom UI again when embed is removed
    this.toggleCustomPlayerVisibility(true);
  }

  toggleCustomPlayerVisibility(visible) {
    const sections = [
      document.querySelector(".track-info"),
      document.querySelector(".music-controls"),
      document.querySelector(".volume-control"),
      document.querySelector(".progress-container"),
    ];
    sections.forEach((el) => {
      if (el) el.style.display = visible ? "" : "none";
    });
  }

  togglePlayPause() {
    if (!this.audio) return;

    if (this.isPlaying) {
      this.audio.pause();
      this.isPlaying = false;
      this.playPauseBtn.innerHTML = '<i class="fas fa-play"></i>';
    } else {
      this.audio.play();
      this.isPlaying = true;
      this.playPauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
    }
  }

  previousTrack() {
    // For now, just restart current track
    if (this.audio) {
      this.audio.currentTime = 0;
    }
  }

  nextTrack() {
    // For now, just restart current track
    if (this.audio) {
      this.audio.currentTime = 0;
    }
  }

  setVolume(volume) {
    if (this.audio) {
      this.audio.volume = volume / 100;
    }

    const volumeIcon = document.querySelector(".volume-control i");
    if (volume == 0) {
      volumeIcon.className = "fas fa-volume-mute";
    } else if (volume < 50) {
      volumeIcon.className = "fas fa-volume-down";
    } else {
      volumeIcon.className = "fas fa-volume-up";
    }
  }

  seekTo(event) {
    if (!this.audio) return;

    const rect = this.progressBar.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const percentage = clickX / rect.width;
    const newTime = percentage * this.audio.duration;

    this.audio.currentTime = newTime;
  }

  updateProgress() {
    if (!this.audio) return;

    const progress = this.progressBar.querySelector(".progress");
    const percentage = (this.audio.currentTime / this.audio.duration) * 100;
    progress.style.width = `${percentage}%`;

    this.currentTimeSpan.textContent = this.formatTime(this.audio.currentTime);
  }

  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }
}

// Initialize music player
let musicPlayer;

function initMusicPlayer() {
  musicPlayer = new SpotifyMusicPlayer();
}

// Prevent SDK global callback error if the Web Playback SDK script is loaded
// We are not using the SDK player here (only Web API + HTML5 Audio for previews),
// so define a no-op to satisfy the script's expected global.
window.onSpotifyWebPlaybackSDKReady =
  window.onSpotifyWebPlaybackSDKReady || function () {};

// Project folder functionality
function initProjectFolders() {
  const projectFolders = document.querySelectorAll(".project-folder");

  const projectUrls = {
    goldenbook: "https://goldenbookofficial.vercel.app/",
    "triangle-completion":
      "https://github.com/sabpdo/Unity-Triangle_Completion",
    "leftover-love": "https://leftover-love.vercel.app/welcome",
    "eco-calc": "https://devpost.com/software/eco-calc",
    qoom: "https://kindswan26.qoom.space/edit/Unnamed/index.html",
    portfolio: "#", // Current page
    more: "https://github.com/sabpdo",
  };

  projectFolders.forEach((folder) => {
    folder.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      const projectType = folder.getAttribute("data-project");
      const url = projectUrls[projectType];

      if (url && url !== "#") {
        // Add a nice click animation
        folder.style.transform = "scale(0.95)";
        setTimeout(() => {
          folder.style.transform = "";
          window.open(url, "_blank");
        }, 150);
      } else if (projectType === "portfolio") {
        // For portfolio, just close the modal since we're already here
        hideAllContentSections();
      }
    });

    // Add keyboard accessibility
    folder.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        folder.click();
      }
    });

    // Make folders focusable
    folder.setAttribute("tabindex", "0");
    folder.setAttribute("role", "button");
    folder.setAttribute(
      "aria-label",
      `Open ${folder.querySelector(".folder-name").textContent} project`
    );
  });
}

// Briefcase Experience Animations
// Entrance motion is CSS-only (cardRise in styles.css, scoped to
// .content-section.active) so cards rise cleanly with no JS stagger,
// hover transforms, or typewriter effects fighting it.
function initBriefcaseAnimations() {}

// Collapsible Section Functionality
function toggleSection(sectionName) {
  const content = document.getElementById(sectionName + "-content");
  const button = document.querySelector(
    `[onclick="toggleSection('${sectionName}')"]`
  );
  const icon = button.querySelector("i");

  if (content.classList.contains("collapsed")) {
    // Expand section
    content.classList.remove("collapsed");
    button.classList.remove("collapsed");
    // Delay icon rotation slightly for smoother animation
    setTimeout(() => {
      icon.style.transform = "rotate(0deg)";
    }, 50);
  } else {
    // Collapse section
    content.classList.add("collapsed");
    button.classList.add("collapsed");
    icon.style.transform = "rotate(-90deg)";
  }
}

// Close Briefcase Modal Function
function closeBriefcaseModal() {
  const experienceSection = document.getElementById("experience");
  if (experienceSection) {
    experienceSection.classList.remove("active");
    experienceSection.style.display = "none";
    // Show music player when experience modal closes
    showMusicPlayer();
    // Re-enable scrolling when modal closes
    enableBodyScroll();
  }
}

// Initialize briefcase animations when DOM is loaded
document.addEventListener("DOMContentLoaded", () => {
  initBriefcaseAnimations();
});

// Clean up on page unload
window.addEventListener("beforeunload", () => {
  if (animationId) {
    cancelAnimationFrame(animationId);
  }
});
