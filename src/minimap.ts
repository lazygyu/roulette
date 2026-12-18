import { initialZoom } from './data/constants';
import type { StageDef } from './data/maps';
import type { Marble } from './marble';
import type { RenderParameters } from './rouletteRenderer';
import type { ColorTheme } from './types/ColorTheme';
import type { MapEntityState } from './types/MapEntity.type';
import type { Rect } from './types/rect.type';
import type { VectorLike } from './types/VectorLike';
import type { UIObject } from './UIObject';
import { bound } from './utils/bound.decorator';

/** 미니맵 최대 배율. 맵이 길거나 넓으면 이보다 작아진다 */
const MINIMAP_SCALE = 4;
/** 기본으로 보여주는 가로 범위 (공식 맵 크기). 맵 공유마당의 넓은 맵은 장애물이 있는 만큼 넓혀 보여준다 */
const MINIMAP_MIN_X = 0;
const MINIMAP_UNITS = 26;
/** 미니맵 구슬을 나눠 칠하는 색 묶음 수 */
const MARBLE_COLOR_GROUPS = 36;
/** 미니맵은 좌측에 세로로 긴 스트립이다. 다른 HUD가 피해가려면 이 값이 필요하다 */
export const MINIMAP_INSET = 10;
export const MINIMAP_WIDTH = MINIMAP_UNITS * MINIMAP_SCALE;

export class Minimap implements UIObject {
  private ctx!: CanvasRenderingContext2D;
  private lastParams: RenderParameters | null = null;

  private _onViewportChangeHandler: ((pos?: VectorLike) => void) | null = null;
  private boundingBox: Rect;
  private mousePosition: { x: number; y: number } | null = null;
  private scale = MINIMAP_SCALE;
  /** 지금 맵의 가로 범위. 맵이 바뀔 때만 다시 계산한다 */
  private rangeStage: StageDef | null = null;
  private range = { minX: MINIMAP_MIN_X, maxX: MINIMAP_MIN_X + MINIMAP_UNITS };

  constructor() {
    this.boundingBox = {
      x: MINIMAP_INSET,
      y: MINIMAP_INSET,
      w: MINIMAP_WIDTH,
      h: 0,
    };
  }

  getBoundingBox(): Rect | null {
    return this.boundingBox;
  }

  onViewportChange(callback: (pos?: VectorLike) => void) {
    this._onViewportChangeHandler = callback;
  }

  update(): void {
    // nothing to do
  }

  @bound
  onMouseMove(e?: { x: number; y: number }) {
    if (!e) {
      this.mousePosition = null;
      if (this._onViewportChangeHandler) {
        this._onViewportChangeHandler();
      }
      return;
    }
    if (!this.lastParams) return;
    this.mousePosition = {
      x: e.x,
      y: e.y,
    };
    if (this._onViewportChangeHandler) {
      this._onViewportChangeHandler({
        x: this.mousePosition.x / this.scale + this.range.minX,
        y: this.mousePosition.y / this.scale,
      });
    }
  }

  /** 맵의 가로 범위. 기본 범위(0 ~ 26) 와 장애물이 있는 범위를 합친다. 공식 맵은 기본 범위 그대로다 */
  private updateRange(stage: StageDef) {
    if (stage === this.rangeStage) return;
    this.rangeStage = stage;
    let minX = MINIMAP_MIN_X;
    let maxX = MINIMAP_MIN_X + MINIMAP_UNITS;
    for (const entity of stage.entities ?? []) {
      const { x } = entity.position;
      const shape = entity.shape;
      let xs: number[];
      if (shape.type === 'polyline') {
        xs = shape.points.map((p) => x + p[0]);
      } else if (shape.type === 'circle') {
        xs = [x - shape.radius, x + shape.radius];
      } else {
        // 회전하는 상자는 모서리까지의 거리만큼 휩쓸고, 고정된 상자는 놓인 모양 그대로의 가로 폭만 차지한다
        const isRotating = entity.type === 'kinematic' && entity.props.angularVelocity !== 0;
        const reach = isRotating
          ? Math.hypot(shape.width, shape.height)
          : Math.abs(shape.width * Math.cos(shape.rotation)) + Math.abs(shape.height * Math.sin(shape.rotation));
        xs = [x - reach, x + reach];
      }
      for (const v of xs) {
        if (!Number.isFinite(v)) continue;
        minX = Math.min(minX, v);
        maxX = Math.max(maxX, v);
      }
    }
    this.range = { minX: Math.floor(minX), maxX: Math.ceil(maxX) };
  }

  render(ctx: CanvasRenderingContext2D, params: RenderParameters, _width: number, height: number) {
    if (!ctx) return;
    const { stage } = params;
    if (!stage) return;
    this.updateRange(stage);
    const units = this.range.maxX - this.range.minX;
    // 맵이 길어도 화면 세로 안에, 넓어도 원래 미니맵 폭 안에 전부 들어가도록 배율을 줄인다
    // (다른 HUD 가 MINIMAP_WIDTH 를 기준으로 자리를 잡으므로 폭은 넘지 않게 한다)
    const maxHeight = Math.max(0, height - MINIMAP_INSET * 2);
    this.scale = Math.min(MINIMAP_SCALE, maxHeight / stage.goalY, MINIMAP_WIDTH / units);
    this.boundingBox.w = units * this.scale;
    this.boundingBox.h = stage.goalY * this.scale;

    this.lastParams = params;

    this.ctx = ctx;
    ctx.save();
    ctx.fillStyle = params.theme.minimapBackground;
    ctx.translate(MINIMAP_INSET, MINIMAP_INSET);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.range.minX, 0);
    ctx.fillRect(this.range.minX, 0, units, stage.goalY);

    this.ctx.lineWidth = 3 / (params.camera.zoom + initialZoom);
    this.drawEntities(params.entities, params.theme);
    this.drawMarbles(params);
    this.drawViewport(params);

    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'green';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.boundingBox.x, this.boundingBox.y, this.boundingBox.w, this.boundingBox.h);
    ctx.restore();
  }

  private drawViewport(params: RenderParameters) {
    this.ctx.save();
    const { camera, size } = params;
    const zoom = camera.zoom * initialZoom;
    const w = size.x / zoom;
    const h = size.y / zoom;
    this.ctx.strokeStyle = params.theme.minimapViewport;
    this.ctx.lineWidth = 1 / zoom;
    this.ctx.strokeRect(camera.x - w / 2, camera.y - h / 2, w, h);
    this.ctx.restore();
  }

  private drawEntities(entities: MapEntityState[], theme: ColorTheme) {
    this.ctx.save();
    entities.forEach((entity) => {
      this.ctx.save();
      this.ctx.fillStyle = entity.shape.color ?? theme.entity[entity.shape.type].fill;
      this.ctx.strokeStyle = entity.shape.color ?? theme.entity[entity.shape.type].outline;
      this.ctx.translate(entity.x, entity.y);
      this.ctx.rotate(entity.angle);

      this.ctx.save();
      const shape = entity.shape;
      switch (shape.type) {
        case 'box': {
          const w = shape.width * 2;
          const h = shape.height * 2;
          this.ctx.rotate(shape.rotation);
          this.ctx.fillRect(-w / 2, -h / 2, w, h);
          break;
        }
        case 'circle':
          this.ctx.beginPath();
          this.ctx.arc(0, 0, shape.radius, 0, Math.PI * 2, false);
          this.ctx.stroke();
          break;
        case 'polyline':
          if (shape.points.length > 0) {
            this.ctx.beginPath();
            this.ctx.moveTo(shape.points[0][0], shape.points[0][1]);
            for (let i = 1; i < shape.points.length; i++) {
              this.ctx.lineTo(shape.points[i][0], shape.points[i][1]);
            }
            this.ctx.stroke();
          }
          break;
      }
      this.ctx.restore();
      this.ctx.restore();
    });
    this.ctx.restore();
  }

  /** 구슬마다 따로 칠하면 구슬 수만큼 느려지므로, 비슷한 색끼리 묶어 색마다 한 번만 칠한다 */
  private drawMarbles({ marbles }: RenderParameters) {
    const groups: Marble[][] = Array.from({ length: MARBLE_COLOR_GROUPS }, () => []);
    const hueStep = 360 / MARBLE_COLOR_GROUPS;
    for (const marble of marbles) {
      groups[Math.floor(marble.hue / hueStep) % MARBLE_COLOR_GROUPS].push(marble);
    }

    groups.forEach((group, i) => {
      if (group.length === 0) return;
      this.ctx.fillStyle = `hsl(${(i + 0.5) * hueStep} 100% 70%)`;
      this.ctx.beginPath();
      for (const marble of group) {
        // position 은 읽을 때마다 물리 엔진에 묻는다
        const { x, y } = marble.position;
        // 앞 구슬의 원과 선으로 이어지지 않게 시작점을 옮긴다
        this.ctx.moveTo(x + marble.size, y);
        this.ctx.arc(x, y, marble.size, 0, Math.PI * 2);
      }
      this.ctx.fill();
    });
  }
}
