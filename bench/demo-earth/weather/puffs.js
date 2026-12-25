import {localLimit, localShare} from './flyby-field.js';
import {flybyBridge} from './flyby-bridge.js';
import {convergence, detailShare, nearShare, nearSteps, coreSettings} from './near-flight.js';
import {flightTarget, flightHistory} from './resolve-flight.js';
import {steps22} from './volume.js';
import {depthHistory} from './depth-history.js';
import {sunColumns, useShafts, lightSteps} from './sun-columns.js';
import {occlusionPass} from './occlusion.js';
import {bands} from './profile.js';
import {ORBIT_HANDOFF_KM} from './altitude.js';
import {Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget} from 'three';
import {RADIUS} from '../navigation.js';
import {fragmentShader} from './puff-shader.js';

const vertexShader = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}';
export function puffPass(uniforms, shore) {
  // A standalone pass may be created without the calendar atlas uniforms.
  for (const name of ['followColumn', 'livingCells', 'traceSky', 'skyBeams'])
    uniforms[name] ??= {value: false};
  let buffer = new WebGLRenderTarget(1, 1, {depthBuffer: false}),
    prior = buffer.clone();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new Scene();
  const history = {value: null},
    historyWeight = {value: 0},
    sequence = {value: 0};
  let pose = '',
    frames = 0,
    previousTime = 0,
    previousDrift = 0,
    previousAge = -1;
  const oldForward = {value: new Vector3()},
    oldRight = {value: new Vector3()},
    oldTop = {value: new Vector3()},
    eyeDelta = {value: new Vector3()},
    oldLens = {value: new Vector2(1, 1)},
    windDelta = {value: 0};
  const eye = new Vector3(),
    previousEye = new Vector3();
  let viewKey = '';
  uniforms.columnShift = {value: new Vector2()};
  uniforms.columnZoom = {value: 1};
  uniforms.terrainAir = {value: 0};
  const occlusion = occlusionPass(),
    surfaceDepth = {value: null};
  const clipWeather = (uniforms.clipWeather = {value: false});
  const cloudsAfter = (uniforms.cloudsAfter = {value: false});
  const unified22 = (uniforms.unified22 = {value: false});
  const nearField = (uniforms.nearField = {value: false});
  const bridge = flybyBridge(uniforms, shore, vertexShader);
  const steady = {value: false},
    detailed = {value: false};
  const useGrid22 = {value: false};
  let extra = null,
    pipeline = 'standard';
  function configure(mode) {
    if (pipeline === mode) return;
    const half = mode === 'fp16',
      near = half || mode === 'packed';
    extra?.dispose();
    buffer.dispose();
    prior.dispose();
    const make = () => (near ? flightTarget(half) : new WebGLRenderTarget(1, 1, {depthBuffer: false}));
    buffer = make();
    prior = make();
    extra = near
      ? flightHistory(material.uniforms, vertexShader, half)
      : mode === 'lab'
        ? depthHistory(material.uniforms, vertexShader)
        : null;
    material.defines = near
      ? half
        ? {NEAR23: 1}
        : {NEAR23: 1, PACKED23: 1}
      : mode === 'lab'
        ? {DISTANCE22: 1}
        : {};
    material.needsUpdate = true;
    pipeline = mode;
    pose = viewKey = '';
    frames = 0;
  }
  const marchCount = {value: 24};
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      ...uniforms,
      surfaceDepth,
      useGrid22,
      steady,
      detailed,
      history,
      historyWeight,
      sequence,
      tower: shore.volume.uniforms.tower,
      eddy: shore.volume.uniforms.eddy,
      shadeGrid: shore.flyby?.uniforms.shadeGrid ?? {value: null},
      marchCount,
      oldForward,
      oldRight,
      oldTop,
      eyeDelta,
      oldLens,
      windDelta,
    },
    depthTest: false,
    depthWrite: false,
  });
  const columns = sunColumns(material.uniforms, camera, shore.flyby?.shader);
  const renderCell = (uniforms.renderCell = {value: false});
  const projected = (uniforms.projected = {value: false});
  const castShadows = (uniforms.castShadows = {value: true});
  const shaftsOn = (uniforms.shaftsOn = {value: false});
  const airSteps = {value: 8};
  Object.assign(material.uniforms, {shaftsOn, airSteps, sunColumns: {value: columns.texture}});
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const size = {value: new Vector2()};
  Object.assign(uniforms, {puffSize: size, puffImage: {value: buffer.texture}});
  return {
    bridge,
    // With after, flight clouds wait for the finished ground: call the function returned
    // with one that measures the distances to it.
    draw(renderer, s, w, h, level, world, worldCamera, dt = 0, after = false) {
      const choice = document.getElementById('cloud22')?.value;
      const request = choice === 'hybrid';
      const unified = (unified22.value =
        (choice === 'unified' ||
          choice === 'near' ||
          choice === 'steady' ||
          choice === 'detail' ||
          request) &&
        !uniforms.stormOn.value &&
        !shore.field.cell);
      const supported = request && shore.flyby && renderer.extensions?.has('EXT_color_buffer_float');
      const hybrid = Boolean(unified && supported && s.km < localLimit);
      detailed.value = unified && (choice === 'detail' || request);
      steady.value = detailed.value || (unified && choice === 'steady');
      const near = (nearField.value = steady.value || (unified && choice === 'near'));
      s.cloudPass = null;
      s.columnRefresh = null;
      clipWeather.value = cloudsAfter.value = false;
      size.value.set(0, 0);
      s.cloudHistory = 0;
      renderCell.value = shaftsOn.value = projected.value = false;
      // Keep just the existing 72 km solar grid attached to this route.
      // The expensive local volume still stops at its original distance.
      uniforms.followColumn.value = Boolean(s.marine57 && unified && supported && uniforms.traceSky.value);
      uniforms.livingCells.value = Boolean(s.cells57 && !s.storm && !s.flybyPass);
      uniforms.skyBeams.value = Boolean(s.beams57 && uniforms.cloudAmount.value &&
        !uniforms.stormOn.value && document.getElementById('beams').checked);
      castShadows.value = document.getElementById('shadows').checked;
      uniforms.gulf.value = shore.field.region;
      if (
        !uniforms.cloudAmount.value ||
        !uniforms.decks.value.x ||
        (s.km > ORBIT_HANDOFF_KM && !uniforms.followColumn.value) ||
        !document.getElementById('puffs').checked
      ) {
        columns.invalidate();
        bridge.prepare(s, false);
        bridge.dispose();
        pose = '';
        viewKey = '';
        const status = document.getElementById('cost22');
        const text = s.km > ORBIT_HANDOFF_KM ? 'Orbital weather' : 'Cumulus off';
        if (status && status.textContent !== text) status.textContent = text;
        return;
      }
      const cloudScale = level === 0 ? s.cloudScale ?? 1 : 1;
      bridge.prepare(s, hybrid, localShare[level] * cloudScale);
      if (!hybrid) bridge.dispose();
      renderCell.value = Boolean(shore.field.cell);
      const beams = document.getElementById('beams').checked;
      const active = useShafts(
        beams || castShadows.value || unified,
        s.km,
        s.up.dot(uniforms.sun.value),
        s.up.z,
        uniforms.stormOn.value,
      );
      shaftsOn.value = active && beams;
      projected.value = active || (uniforms.followColumn.value &&
        useShafts(true, 0, s.up.dot(uniforms.sun.value), s.up.z, uniforms.stormOn.value));
      useGrid22.value = projected.value && unified;
      let lightRefresh = false;
      if (projected.value) {
        airSteps.value = lightSteps[level];
        lightRefresh = columns.draw(renderer, level, s.cloudReplay, dt, cloudScale, shore.atlas, s.marine57?.anchor);
        s.columnRefresh = lightRefresh;
        uniforms.gulf.value = columns.texture;
      } else columns.invalidate();
      if (s.km > ORBIT_HANDOFF_KM) {
        pose = viewKey = '';
        const status = document.getElementById('cost22');
        const text = 'Orbital weather · Mediterranean';
        if (status && status.textContent !== text) status.textContent = text;
        return;
      }
      const lab = document.getElementById('depthHistory22');
      if (lab) lab.disabled = !unified || near;
      const clipping = Boolean(
        world &&
        (hybrid || uniforms.homeCover.value >= 0 || uniforms.valleyMode?.value > 0) &&
        !uniforms.stormOn.value &&
        !renderCell.value &&
        s.km < 32 &&
        document.getElementById('depth21').checked,
      );
      const depth = unified && clipping && lab?.checked;
      const half = near && renderer.extensions?.has('EXT_color_buffer_float');
      configure(near ? (half ? 'fp16' : 'packed') : depth ? 'lab' : 'standard');
      // Byte targets round away the small steps of a long history. They keep the fixed dither.
      const converging = detailed.value && half;
      const scale = cloudScale * (hybrid
        ? localShare[level]
        : detailed.value
          ? detailShare[level]
          : near
            ? nearShare[level]
            : [0.59, 0.62, 0.65, 0.69, 0.74, 0.79, 0.87][level]);
      marchCount.value = hybrid
        ? [22, 24, 26, 28, 30, 34, 38][level]
        : near
          ? nearSteps[level]
          : unified
            ? steps22[level]
            : [25, 26, 28, 30, 32, 36, 41][level];
      const round = hybrid ? Math.round : Math.ceil;
      buffer.setSize(Math.max(1, round(w * scale)), Math.max(1, round(h * scale)));
      clipWeather.value = clipping;
      cloudsAfter.value = after && hybrid && clipping;
      s.cloudPass = {
        model: hybrid
          ? 'E24'
          : detailed.value
            ? 'E23.2'
            : steady.value
              ? 'E23.1'
              : near
                ? 'E23'
                : unified
                  ? 'E22'
                  : 'E21.2',
        width: buffer.width,
        height: buffer.height,
        steps: marchCount.value,
        lightRefresh,
        cloudScale,
        localSteps: hybrid ? shore.volume.budget.tier.steps : 0,
        localCover: hybrid ? uniforms.amount.value : 0,
        separateDepth: !!extra,
        pipeline,
        level,
        clock: uniforms.clockSeconds.value,
      };
      const status = document.getElementById('cost22');
      const label = uniforms.stormOn.value
        ? 'Dedicated storm'
        : (hybrid
            ? 'Flyby 17 · ' + s.cloudPass.localSteps + ' + Earth · '
            : request && !supported
              ? 'E23.2 fallback · '
              : '') +
          buffer.width +
          ' × ' +
          buffer.height +
          ' · ' +
          marchCount.value +
          ' steps max · L' +
          (level + 1) +
          (near ? ' · ' + (half ? 'FP16' : '8-bit') : '');
      if (status && status.textContent !== label) status.textContent = label;
      const valley =
        near ||
        clipWeather.value ||
        (uniforms.homeCover?.value >= 0 && s.km < bands.lowBand[1] + uniforms.cloudLift.value && !uniforms.stormOn.value);
      const revision = [
        unified,
        s.cloudReplay,
        uniforms.terrainAir.value > 0,
        // A smoothly changing annual profile should not reject every
        // frame. Large steps are still covered by the time and wind gates.
        ...(s.year ? [s.year.profile] : uniforms.formation?.value ?? []),
        uniforms.meteo?.value,
        pipeline,
        steady.value,
        detailed.value,
        hybrid,
        s.plane?.shifts,
        s.plane?.cabin,
        s.surveyStats?.traversal?.engine,
      ].join('/');
      const frameKey = valley
        ? [
            revision,
            cloudScale,
            w,
            h,
            level,
            clipWeather.value,
            s.homeWeather,
            uniforms.grouped.value,
            shaftsOn.value,
          ].join('/')
        : '';
      eye.copy(s.up).multiplyScalar(RADIUS + s.km);
      eyeDelta.value.subVectors(eye, previousEye);
      windDelta.value = uniforms.clockSeconds.value - previousDrift;
      const key = [
        revision,
        cloudScale,
        w,
        h,
        level,
        s.km,
        ...s.up,
        ...s.east,
        s.tilt,
        s.roll,
        s.magnification,
        uniforms.stormOn.value,
        uniforms.grouped.value,
        uniforms.homeCover?.value,
        renderCell.value,
        shaftsOn.value,
      ].join('/');
      // Fast wind can move a cloud across several texels during the history window.
      const moving = uniforms.clockSeconds.value - previousDrift > 0.25;
      if (!valley)
        frames =
          pose === key && Math.abs(s.weatherUTC - previousTime) < 60000
            ? Math.min(moving ? 1 : 7, frames + 1)
            : 0;
      if (valley) {
        const valid =
          viewKey === frameKey &&
          Math.abs(oldLens.value.y - uniforms.lens.value.y) < 0.03 &&
          eyeDelta.value.lengthSq() < 0.012 &&
          oldForward.value.dot(uniforms.forward.value) > 0.99 &&
          oldTop.value.dot(uniforms.topDir.value) > 0.99 &&
          Math.abs(s.weatherUTC - previousTime) < 60000 &&
          Math.abs(windDelta.value) < 0.75;
        frames = valid ? Math.min(converging ? convergence.frames : 4, frames + 1) : 0;
      }
      viewKey = frameKey;
      const age = shore.field.cell?.age ?? -1;
      if (Math.abs(age - previousAge) > 0.25) frames = 0;
      previousAge = age;
      previousDrift = uniforms.clockSeconds.value;
      pose = key;
      previousTime = s.weatherUTC;
      const limit = converging ? convergence.history : near ? coreSettings.history : 1;
      historyWeight.value = Math.min(limit, frames / (frames + 1));
      if (renderCell.value)
        historyWeight.value = Math.min(historyWeight.value, shore.field.cell.flash > 0.01 ? 0.08 : 0.4);
      // A moving valley camera already supplies subpixel variation. Avoid a new random phase every frame.
      if (near) {
        if (!frames) sequence.value = 0;
        else if (converging || Math.abs(windDelta.value) > 0.00001 || eyeDelta.value.lengthSq() > 1e-10)
          sequence.value = (sequence.value + 1) % 64;
      } else sequence.value = frames && !valley && !unified ? (sequence.value + 1) % 256 : 0;
      history.value = prior.texture;
      size.value.set(w, h);
      const march = (measure) => {
        if (clipping) surfaceDepth.value = measure(renderer, buffer.width, buffer.height);
        const target = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(extra ? extra.begin(buffer.width, buffer.height) : buffer);
          renderer.render(scene, camera);
          extra?.finish(renderer, camera, buffer, prior);
          uniforms.puffImage.value = hybrid
            ? bridge.draw(
                renderer,
                clipping ? surfaceDepth.value : null,
                buffer,
                frames > 0,
                s,
                buffer.textures[1],dt,
              )
            : buffer.texture;
        } finally {
          renderer.setRenderTarget(target);
        }
        if (valley) {
          previousEye.copy(eye);
          oldForward.value.copy(uniforms.forward.value);
          oldRight.value.copy(uniforms.right.value);
          oldTop.value.copy(uniforms.topDir.value);
          oldLens.value.copy(uniforms.lens.value);
          s.cloudHistory = historyWeight.value;
        }
        [prior, buffer] = [buffer, prior];
      };
      if (cloudsAfter.value) return march;
      march(() => occlusion.draw(renderer, world, worldCamera, buffer.width, buffer.height));
    },
    resetContext() {
      pose = '';
      viewKey = '';
      frames = 0;
      buffer.dispose();
      prior.dispose();
      extra?.dispose();
      columns.dispose();
      bridge.dispose();
      occlusion.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
    dispose() {
      extra?.dispose();
      columns.dispose();
      bridge.dispose();
      occlusion.dispose();
      material.dispose();
      quad.geometry.dispose();
      buffer.dispose();
      prior.dispose();
    },
  };
}
