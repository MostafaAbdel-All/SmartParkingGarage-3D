# 🚗 3D Smart Parking Garage Simulation (Three.js / WebGL)

An interactive 3D real-time simulation of an automated smart parking garage built with **Three.js (WebGL)**, **HTML5**, **CSS3**, and **Vanilla JavaScript** for the **Computer Graphics** course. This project demonstrates core 3D rendering principles including **Hierarchical Modeling (Scene Graph)**, **Pivot Point Rotations**, **Procedural Dynamic Textures**, **Path Interpolation**, and **Real-Time Shadow Mapping**.

🔗 **Live Demo:** [https://MostafaAbdel-All.github.io/SmartParkingGarage-3D/](https://MostafaAbdel-All.github.io/SmartParkingGarage-3D/)

---

## 📂 Project Structure

```text
SmartParkingGarage/
├── index.html          # Main UI layout, HUD telemetry & control panel
├── style.css           # Custom styling & responsive scrollbars
├── script.js           # Three.js 3D garage, vehicle AI & collision avoidance
└── README.md           # Project documentation
```

---

## ✨ Key Features & Computer Graphics Concepts

* **Hierarchical Vehicle & Gate Modeling (`Scene Graph`):**
  * Each vehicle consists of a root `THREE.Group` with 4 child wheel assemblies that rotate around their local X-axis proportionally to linear displacement ($\theta = \frac{\Delta s}{r}$).
  * Entry/Exit **Barrier Gates** and **CCTV Security Cameras** use dedicated `Pivot Groups` for realistic hinge and pan rotations.
* **Procedural Dynamic Textures (`THREE.CanvasTexture`):**
  * An overhead LED signboard dynamically renders live free/occupied slot counts (`FREE: X/6` or `LOT FULL`) onto an offscreen HTML5 `<canvas>` updated in real time.
* **Waypoint Path Interpolation & Collision Avoidance:**
  * Smooth multi-waypoint navigation with shortest-angle heading alignment, blinking turn signals, reverse lights, and forward-cone vehicle-to-vehicle collision avoidance.
* **Multi-Source Lighting & Day/Night Mode:**
  * Switch seamlessly between **Day Mode** (Directional Sunlight + `PCFSoftShadowMap`) and **Night Mode** (corner street `PointLight` illumination and emissive vehicle headlights).
* **Multiple Camera Views:**
  * Cycle between 3 preset orbit views (Isometric Overview, Top-Down Architectural Plan, Entry Gate Close-up) or switch to **Driver First-Person View** inside active moving vehicles.

---

## ⌨️ Controls & Keyboard Shortcuts

| Key / Action | Function |
| :--- | :--- |
| **`N`** | Spawn & auto-park a new car |
| **`E`** | Dispatch a random parked car to exit |
| **`A`** | Toggle continuous **Auto Traffic** mode |
| **`D`** | Toggle **Driver First-Person Camera** |
| **`L`** | Switch between **Day Mode** & **Night Mode** |
| **`C`** | Cycle through preset camera angles |
| **Click Slot Card** | Park a car into a free bay (`A1`–`B3`) or exit an occupied bay |
| **Entry / Exit Gate Buttons** | Cycle gate control between `AUTO`, `OPEN`, and `LOCKED` |

---

## 🚀 How to Run Locally

No build tools, servers, or package installations are required:
1. Clone this repository:
   ```bash
   git clone https://github.com/MostafaAbdel-All/SmartParkingGarage-3D.git
   ```
2. Open `index.html` directly in any modern web browser (**Chrome**, **Edge**, **Firefox**, or **Safari**).

---

## 🛠️ Technologies Used
* **Three.js (r128)** – WebGL 3D rendering, PBR materials, shadow mapping, and `OrbitControls`
* **HTML5 & CSS3 (Tailwind CSS)** – Responsive HUD telemetry and interactive control panels
* **Vanilla JavaScript (ES6+)** – Real-time animation loop (`requestAnimationFrame`) and vehicle path/collision logic