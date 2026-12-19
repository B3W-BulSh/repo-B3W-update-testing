import UnitMapPin from "./UnitMapPin";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { warehouseScene } from "./warehouseScene";
import "../styles/warehouse-orbit.css";

export default function WarehouseOrbit({
  slots,
  showPin = false,
  onSelect,
  onTogglePin,
  lang,
  zoom,
  setZoom,
  turns,
  reset,
  focus,
  tooltip,
  fallback,
}) {
  const root = useRef(null);
  const labelStart = useRef(null);
  const viewer = useRef(null);
  const savedCamera = useRef(null);
  const latest = useRef(null);
  const selected = slots.find((s) => s.isCustomerUnit)?.unitId;
  const key = slots.map((s) => [s.unitId, s.model, s.colIndex, s.rowIndex].join("-")).join(",");
  useEffect(() => {
    latest.current = { slots, onSelect, onTogglePin, setZoom, selected, fallback, zoom };
  });
  useEffect(() => {
    const el = root.current;
    const switchToFallback = () => latest.current.fallback();
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      switchToFallback();
      return;
    }
    const canvas = renderer.domElement;
    el.prepend(canvas);
    canvas.setAttribute("aria-hidden", "true");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const camera = new THREE.OrthographicCamera(-40, 40, 30, -30, 0.1, 350);
    camera.position.set(50, 60, 90);
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 3, 0);
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = 1.38;
    controls.minZoom = 0.35;
    controls.maxZoom = 3;
    controls.rotateSpeed = 0.72;
    controls.screenSpacePanning = true;
    controls.zoomToCursor = true;
    controls.update();
    controls.saveState();
    if (savedCamera.current) {
      camera.position.copy(savedCamera.current.position);
      controls.target.copy(savedCamera.current.target);
      controls.update();
    }
    let frame,
      disposed = false;
    function requestRender() {
      if (!frame && !disposed) frame = requestAnimationFrame(draw);
    }
    const gateLabel = el.querySelector(".orbit-gate");
    const color = name => getComputedStyle(el).getPropertyValue(name).trim() || undefined;
    const { scene, targets, gate, highlight, dispose } = warehouseScene(latest.current.slots, requestRender,
      color("--unit-selected"), color("--gate-color"), color("--gate-floor"));
    const labels = Array.from(el.querySelectorAll("[data-unit-id]"));
    const ray = new THREE.Raycaster();
    const meshes = targets.flatMap((item) => item.bounds);
    function pick(e) {
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - rect.left) * 2) / rect.width - 1,
          1 - ((e.clientY - rect.top) * 2) / rect.height,
        ),
        camera,
      );
      return ray.intersectObjects(meshes, false)[0]?.object.userData.id;
    }
    function draw() {
      frame = 0;
      const width = el.clientWidth,
        height = el.clientHeight;
      if (!width || !height) return;
      renderer.render(scene, camera);
      const cameraDirection = camera.position.clone().sub(controls.target).normalize();
      const occupied = [];
      const positions = targets.map(({ anchor, hit }, index) => {
        const pos = anchor.clone().project(camera);
        const x = ((pos.x + 1) * width) / 2,
          y = ((1 - pos.y) * height) / 2;
        const mine = hit.userData.id === latest.current.selected;
        return { index, x, y, priority: mine ? 1000 : anchor.dot(cameraDirection) };
      });
      positions
        .sort((a, b) => b.priority - a.priority)
        .forEach(({ index, x, y }) => {
          const label = labels[index];
          const w = label.offsetWidth / 2;
          const hide =
            x < -w ||
            x > width + w ||
            y < -12 ||
            y > height + 12 ||
            occupied.some((p) => Math.abs(x - p.x) < w + p.w + 2 && Math.abs(y - p.y) < 22);
          label.style.visibility = hide ? "hidden" : "visible";
          label.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
          if (!hide) {
            occupied.push({ x, y, w });
            const pin = label.querySelector(".unit-map-pin");
            if (pin) occupied.push({ x, y: y - (label.offsetHeight + pin.clientHeight) / 2, w: pin.clientWidth / 2 });
          }
        });

      // Keep the entrance legible when a rotation projects it behind a unit label.
      const point = gate.clone().project(camera);
      const x = (point.x + 1) * width / 2;
      const y = (1 - point.y) * height / 2;
      const half = gateLabel.offsetWidth / 2;
      const left = Math.min(width - half - 3, Math.max(half + 3, x));
      let top = y - 26;
      while (occupied.some(p => Math.abs(p.x - left) < half + p.w + 3 && Math.abs(p.y - top) < 26)) {
        top -= 26;
      }
      gateLabel.style.visibility = x < 0 || x > width || y < 0 || y > height ? "hidden" : "visible";
      top = Math.max(14, top);
      gateLabel.style.transform = `translate(${left}px,${top}px) translate(-50%,-50%)`;
      gateLabel.style.setProperty("--stem", Math.max(0, y - top - 12) + "px");
      gateLabel.style.setProperty("--offset", (x - left) + "px");
    }
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      fit(w, h);
    }
    function fit(w, h) {
      // Preserve the whole footprint as the camera approaches a top-down view.
      const span = Math.max(73, (Math.max(46, 71 * Math.cos(controls.getPolarAngle()) + 8) * w) / h);
      camera.left = -span / 2;
      camera.right = span / 2;
      camera.top = (span * h) / w / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      requestRender();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const changed = () => {
      if (el.clientWidth && el.clientHeight) fit(el.clientWidth, el.clientHeight);
      latest.current.setZoom(camera.zoom);
      requestRender();
    };
    controls.addEventListener("change", changed);
    let start;
    function down(e) {
      start = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
    }
    function move(e) {
      if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) start = null;
      if (!e.buttons && e.pointerType === "mouse") {
        const id = pick(e);
        canvas.style.cursor =
          id && (latest.current.onSelect ? latest.current.slots.some(s => s.unitId === id && s.selectable !== false) : id === latest.current.selected) ? "pointer" : "grab";
      }
    }
    function up(e) {
      if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return;
      start = null;
      const id = pick(e);
      if (id && latest.current.onSelect) latest.current.onSelect(id);
      else if (id && id === latest.current.selected) latest.current.onTogglePin?.();
    }
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("webglcontextlost", switchToFallback);
    const home = () => {
      controls.reset();
      resize();
    };
    viewer.current = {
      select(id) {
        highlight(id, latest.current.slots);
        requestRender();
      },
      zoom(value) {
        if (Math.abs(camera.zoom - value) < 0.0001) return;
        camera.zoom = value;
        camera.updateProjectionMatrix();
        requestRender();
      },
      rotate(delta) {
        const offset = camera.position.clone().sub(controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), (delta * Math.PI) / 2);
        camera.position.copy(controls.target).add(offset);
        controls.update();
      },
      home,
      focus(id) {
        const target = targets.find((t) => t.hit.userData.id === id);
        if (!target) return;
        const delta = target.hit.position.clone().sub(controls.target);
        camera.position.add(delta);
        controls.target.add(delta);
        controls.update();
        requestRender();
      },
    };
    viewer.current.select(latest.current.selected);
    viewer.current.zoom(latest.current.zoom);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener("change", changed);
      savedCamera.current = { position: camera.position.clone(), target: controls.target.clone() };
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", switchToFallback);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      dispose();
      renderer.dispose();
      canvas.remove();
      viewer.current = null;
    };
  }, [key]);
  const previous = useRef(turns);
  useEffect(() => {
    viewer.current?.select(selected);
  }, [selected, slots, tooltip]);
  useEffect(() => {
    viewer.current?.zoom(zoom);
  }, [zoom]);
  useEffect(() => {
    viewer.current?.rotate(turns - previous.current);
    previous.current = turns;
  }, [turns]);
  useEffect(() => {
    if (reset) viewer.current?.home();
  }, [reset]);
  useEffect(() => {
    if (focus) viewer.current?.focus(selected);
  }, [focus, selected]);
  return (
    <div className="warehouse-orbit" ref={root} data-lenis-prevent>
      {slots.map((s) => {
        const active = (onSelect && s.selectable !== false) || s.isCustomerUnit;
        const Tag = active ? "button" : "span";
        return (
          <Tag
            key={s.unitId}
            type={active ? "button" : undefined}
            aria-label={s.label || s.unitCode}
            aria-pressed={active ? s.isCustomerUnit : undefined}
            data-testid={
              onSelect && s.selectable == null ? "manager-map-unit" : s.isCustomerUnit ? "map-customer-unit" : "map-other-unit"
            }
            data-dim={s.dim || undefined}
            data-model={s.model}
            data-unit-id={s.unitId}
            title={s.label || s.unitCode}
            className={"orbit-plate" + (s.isCustomerUnit ? " orbit-selected" : "")}
            onPointerDown={
              active
                ? (e) => {
                    labelStart.current = [e.clientX, e.clientY];
                  }
                : undefined
            }
            onClick={
              active
                ? (e) => {
                    const start = labelStart.current;
                    if (e.detail && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4)
                      return;
                    if (onSelect) onSelect(s.unitId);
                    else onTogglePin();
                  }
                : undefined
            }
          >
            {showPin && s.isCustomerUnit && <UnitMapPin checked size={34}/>}
            {showPin && s.rentalId && !s.isCustomerUnit && <span aria-hidden="true">✓ </span>}
            {s.statusColor && <i style={{ background: s.statusColor }} />}
            {s.isCustomerUnit && tooltip ? (
              tooltip
            ) : (
              <>
                {s.isCold && "❄ "}
                {s.shortName ?? s.unitCode.replace(/^Gobox\d+-(COLD-)?/i, "")}
              </>
            )}
          </Tag>
        );
      })}
      <span className="orbit-gate">{lang === "vi" ? "Lối ra vào" : "Entry / Exit"}</span>
      <small className="orbit-help">
        {lang === "vi" ? "Kéo để xoay · Cuộn để thu phóng" : "Drag to orbit · Scroll to zoom"}
      </small>
    </div>
  );
}
