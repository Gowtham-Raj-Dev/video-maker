import { INK, blob, circle, ellipse, stick, type Ctx, type Pt } from "./draw";
import type { Arm, Mood } from "./types";

/**
 * The Rico-style cast: thin cartoon people — big round heads, heavy eyelids, stick
 * limbs, mitten hands and big shoes. All our own characters.
 */

export interface ThinLook {
  kind: "rico";
  skin: string;
  /** The eyelids' tint. */
  lid: string;
  top: string;
  legs: string;
  shoes: string;
  hair: string;
  style: "pony" | "bun" | "short" | "bob" | "pigtails" | "spiky" | "curly" | "bald" | "long" | "braid";
  outfit: "dress" | "shirt" | "kurta" | "coat" | "saree" | "uniform" | "apron";
  /** A second colour: the saree's drape, the tie, the cap. */
  accent?: string;
  lashes?: boolean;
  glasses?: boolean;
  freckles?: boolean;
  moustache?: boolean;
  beard?: boolean;
  bindi?: boolean;
  hat?: "cap" | "police" | "chef";
  shades?: boolean;
  earrings?: boolean;
  /** Smaller than a grown-up: children. */
  size?: number;
}

export interface RicoCharacter {
  id: string;
  name: string;
  blurb: string;
  /** The Gemini voice it speaks with unless another is picked. */
  voice: string;
  look: ThinLook;
}

export interface ThinPose {
  t: number;
  /** Mouth opening, 0–1. */
  talk?: number;
  /** Mouth width, 0 round – 1 wide. */
  shape?: number;
  mood?: Mood;
  face?: 1 | -1;
  arm?: Arm;
  jump?: number;
  scale?: number;
  lean?: number;
  /** True when facing straight toward the camera (used for solo/presenter shots). */
  front?: boolean;
}

export const RICO_CHARACTERS: RicoCharacter[] = [
  { id: "rico-meena", name: "Meena", blurb: "Always sleepy, always has a plan", voice: "Leda", look: { kind: "rico", skin: "#E8C9A8", lid: "#E9C46A", top: "#A3B18A", legs: "#E8C9A8", shoes: "#3D405B", hair: "#6D597A", style: "pony", outfit: "dress", lashes: true } },
  { id: "rico-riya", name: "Riya", blurb: "Glasses, too smart for her own good", voice: "Autonoe", look: { kind: "rico", skin: "#D9A679", lid: "#8ECAE6", top: "#F4A261", legs: "#D9A679", shoes: "#264653", hair: "#2B2D42", style: "bob", outfit: "dress", lashes: true, glasses: true } },
  { id: "rico-tara", name: "Tara", blurb: "Pure chaos in pigtails", voice: "Laomedeia", look: { kind: "rico", skin: "#F0D2B6", lid: "#FFAFCC", top: "#9D4EDD", legs: "#F0D2B6", shoes: "#3D405B", hair: "#9C4A1A", style: "pigtails", outfit: "dress", lashes: true, freckles: true } },
  { id: "rico-arjun", name: "Arjun", blurb: "The friend with big ideas", voice: "Puck", look: { kind: "rico", skin: "#D9A679", lid: "#B7B7A4", top: "#E63946", legs: "#3D5A80", shoes: "#F1FAEE", hair: "#22223B", style: "spiky", outfit: "shirt" } },
  { id: "rico-karthik", name: "Karthik", blurb: "Cap on, brain off", voice: "Fenrir", look: { kind: "rico", skin: "#C68E5E", lid: "#A8DADC", top: "#2A9D8F", legs: "#33415C", shoes: "#E9C46A", hair: "#1B1B1E", style: "short", outfit: "shirt", hat: "cap", accent: "#E76F51" } },
  { id: "rico-babu", name: "Babu", blurb: "Curly hair, zero worries", voice: "Achird", look: { kind: "rico", skin: "#B97A4E", lid: "#DDB892", top: "#FFB703", legs: "#5F4B3A", shoes: "#3D405B", hair: "#2B1D14", style: "curly", outfit: "shirt" } },
  { id: "rico-amma", name: "Amma", blurb: "Mom: sees everything", voice: "Kore", look: { kind: "rico", skin: "#D9B08C", lid: "#C9A27E", top: "#B5838D", legs: "#D9B08C", shoes: "#3D405B", hair: "#3D2C2E", style: "bun", outfit: "saree", accent: "#E9C46A", lashes: true, bindi: true } },
  { id: "rico-appa", name: "Appa", blurb: "Dad: one look is enough", voice: "Charon", look: { kind: "rico", skin: "#C68E5E", lid: "#B08968", top: "#F1FAEE", legs: "#495057", shoes: "#2B2D42", hair: "#22223B", style: "short", outfit: "shirt", moustache: true } },
  { id: "rico-paati", name: "Paati", blurb: "Grandma: sharper than everyone", voice: "Gacrux", look: { kind: "rico", skin: "#D4A982", lid: "#C9ADA7", top: "#6A994E", legs: "#D4A982", shoes: "#6B4F3A", hair: "#D6D6D6", style: "bun", outfit: "saree", accent: "#BC4749", glasses: true, bindi: true } },
  { id: "rico-thatha", name: "Thatha", blurb: "Grandpa: stories and naps", voice: "Algenib", look: { kind: "rico", skin: "#C99A6B", lid: "#B5A08A", top: "#F8EDEB", legs: "#F8EDEB", shoes: "#6B4F3A", hair: "#E5E5E5", style: "bald", outfit: "kurta", glasses: true, moustache: true } },
  { id: "rico-teacher", name: "Miss Rose", blurb: "The teacher who has heard it all", voice: "Sulafat", look: { kind: "rico", skin: "#E0B990", lid: "#F28482", top: "#457B9D", legs: "#E0B990", shoes: "#1D3557", hair: "#5C3D2E", style: "short", outfit: "dress", lashes: true, glasses: true } },
  { id: "rico-boss", name: "Boss", blurb: "Meetings, deadlines, sighs", voice: "Orus", look: { kind: "rico", skin: "#D2A07A", lid: "#ADB5BD", top: "#343A40", legs: "#343A40", shoes: "#0B090A", hair: "#3A2E2A", style: "short", outfit: "coat", accent: "#E63946", beard: true } },
  { id: "rico-doctor", name: "Doctor", blurb: "Calm, kind, slightly tired", voice: "Callirrhoe", look: { kind: "rico", skin: "#E3BC9A", lid: "#BDE0FE", top: "#FFFFFF", legs: "#5C677D", shoes: "#3D405B", hair: "#40263A", style: "bob", outfit: "coat", accent: "#2A9D8F", lashes: true } },
  { id: "rico-divya", name: "Divya", blurb: "Long hair, sharp comebacks", voice: "Aoede", look: { kind: "rico", skin: "#E6BE9A", lid: "#F7B2BD", top: "#EF476F", legs: "#E6BE9A", shoes: "#2B2D42", hair: "#2A1A1F", style: "long", outfit: "dress", lashes: true, earrings: true } },
  { id: "rico-priya", name: "Priya", blurb: "College topper with a braid", voice: "Zephyr", look: { kind: "rico", skin: "#CFA07A", lid: "#B8E0D2", top: "#118AB2", legs: "#CFA07A", shoes: "#3D405B", hair: "#1F1A17", style: "braid", outfit: "dress", lashes: true, bindi: true } },
  { id: "rico-vicky", name: "Vicky", blurb: "Too cool, shades always on", voice: "Sadachbia", look: { kind: "rico", skin: "#D9A679", lid: "#ADB5BD", top: "#212529", legs: "#1D3557", shoes: "#F8F9FA", hair: "#3A2618", style: "spiky", outfit: "shirt", shades: true } },
  { id: "rico-surya", name: "Surya", blurb: "The hero of every story", voice: "Iapetus", look: { kind: "rico", skin: "#C8936A", lid: "#B5A08A", top: "#6A4C93", legs: "#22223B", shoes: "#6B4F3A", hair: "#16130F", style: "short", outfit: "shirt", beard: true } },
  { id: "rico-mama", name: "Mama", blurb: "Uncle with advice for everything", voice: "Alnilam", look: { kind: "rico", skin: "#BF8A5E", lid: "#C9A27E", top: "#E9D8A6", legs: "#F8EDEB", shoes: "#6B4F3A", hair: "#2B2B2B", style: "bald", outfit: "kurta", moustache: true } },
  { id: "rico-athai", name: "Athai", blurb: "Aunty who knows all the news", voice: "Despina", look: { kind: "rico", skin: "#DDB08A", lid: "#D8B4E2", top: "#7B2CBF", legs: "#DDB08A", shoes: "#3D405B", hair: "#2D1E2F", style: "bun", outfit: "saree", accent: "#F9C74F", lashes: true, glasses: true, earrings: true, bindi: true } },
  { id: "rico-police", name: "Inspector", blurb: "Stern voice, soft heart", voice: "Rasalgethi", look: { kind: "rico", skin: "#C68E5E", lid: "#B08968", top: "#C2A878", legs: "#8C7851", shoes: "#2B2118", hair: "#1B1B1E", style: "short", outfit: "uniform", hat: "police", accent: "#6B5B3E", moustache: true } },
  { id: "rico-chef", name: "Chef", blurb: "Everything needs more salt", voice: "Umbriel", look: { kind: "rico", skin: "#E0B990", lid: "#F6BD60", top: "#FFFFFF", legs: "#343A40", shoes: "#212529", hair: "#4A3628", style: "short", outfit: "coat", hat: "chef", accent: "#E63946", moustache: true } },
  { id: "rico-annachi", name: "Annachi", blurb: "The shopkeeper who never gives change", voice: "Zubenelgenubi", look: { kind: "rico", skin: "#B97A4E", lid: "#C9A27E", top: "#90BE6D", legs: "#F8F9FA", shoes: "#6B4F3A", hair: "#22201E", style: "curly", outfit: "kurta", moustache: true } },
  { id: "rico-nurse", name: "Nurse", blurb: "Kind, quick, no nonsense", voice: "Erinome", look: { kind: "rico", skin: "#E8C9A8", lid: "#BDE0FE", top: "#F1FAEE", legs: "#E8C9A8", shoes: "#F8F9FA", hair: "#3D2C2E", style: "bun", outfit: "apron", accent: "#48CAE4", lashes: true } },
  { id: "rico-chintu", name: "Chintu", blurb: "Small boy, big questions", voice: "Puck", look: { kind: "rico", skin: "#E0B088", lid: "#FFD6A5", top: "#FB8500", legs: "#023047", shoes: "#D62828", hair: "#1F1A17", style: "short", outfit: "shirt", freckles: true, size: 0.76 } },
];



const LINE = 8;

function armPose(arm: Arm, t: number, front: boolean): [Pt, Pt] {
  const sway = Math.sin(t * 2) * 4;
  // Hanging just outside the body, so both hands always show.
  const hanging: [Pt, Pt] = [[-82, -480], [-112 - sway, -370]];
  switch (arm) {
    case "hold": return front ? [[95, -470], [150, -555]] : [[-20, -470], [70, -545]];
    case "point": return front ? [[120, -590], [225, -640]] : hanging;
    case "up": return front ? [[95, -720], [115, -860]] : hanging;
    case "facepalm": return front ? [[115, -560], [70, -770]] : hanging;
    case "clasp": return front ? [[95, -500], [40, -600]] : [[-10, -500], [30, -600]];
    default: return front ? [[82, -480], [112 + sway, -370]] : hanging;
  }
}

function armPoseFront(arm: Arm, t: number, side: -1 | 1): [Pt, Pt] {
  const sway = Math.sin(t * 2.4 + side) * 5;
  if (side === -1) {
    if (arm === "clasp") return [[-102, -510], [-28, -565]];
    if (arm === "hold") return [[-94, -490], [-122, -400 + sway]];
    return [[-86, -480], [-116 - sway, -368]];
  }
  switch (arm) {
    case "hold": return [[108, -485], [156, -558 + sway]];
    case "point": return [[122, -590], [220, -640 + sway]];
    case "up": return [[104, -715], [126, -850 + sway]];
    case "facepalm": return [[120, -560], [32, -765]];
    case "clasp": return [[102, -510], [28, -565]];
    default: return [[86, -480], [116 + sway, -368]];
  }
}

/** A person standing at `x` with their feet on `y`; about 1000 units tall at scale 1. */
export function drawThin(ctx: Ctx, x: number, y: number, look: ThinLook, pose: ThinPose) {
  const { t, talk = 0, mood = "normal", arm = "down" } = pose;
  const front = Boolean(pose.front);
  const face = front ? 1 : (pose.face ?? 1);
  const scale = (pose.scale ?? 1) * (look.size ?? 1);
  const bob = talk > 0.05 ? -talk * 6 : Math.sin(t * 2.2 + x) * 3;
  const skirt = look.outfit === "dress" || look.outfit === "saree" || look.outfit === "apron";
  const pants = !skirt;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.beginPath();
  ellipse(ctx, 0, 6, 120, 18);
  ctx.fill();
  ctx.translate(0, -(pose.jump ?? 0));
  ctx.rotate((pose.lean ?? 0) * face);
  ctx.scale(face, 1);

  // Legs and big shoes.
  for (const side of [-1, 1] as const) {
    if (pants) stick(ctx, [[side * 30, -400], [side * 30, -44]], look.legs, 34);
    else stick(ctx, [[side * 26, -300], [side * 26, -40]], look.legs, 20);
    blob(ctx, look.shoes, () => ellipse(ctx, side * (pants ? 30 : 26) + (front ? side * 14 : 26), -24, front ? 50 : 58, 26), LINE);
  }
  ctx.translate(0, bob);

  // The body.
  if (skirt) {
    blob(ctx, look.top, () => {
      ctx.moveTo(-58, -630);
      ctx.lineTo(58, -630);
      ctx.lineTo(108, -290);
      ctx.lineTo(-108, -290);
      ctx.closePath();
    }, LINE);
    if (look.outfit === "saree") {
      // The drape, shoulder to hip.
      blob(ctx, look.accent ?? "#E9C46A", () => {
        ctx.moveTo(-58, -630);
        ctx.lineTo(-14, -630);
        ctx.lineTo(102, -330);
        ctx.lineTo(108, -290);
        ctx.lineTo(52, -290);
        ctx.closePath();
      }, 6);
    }
    if (look.outfit === "apron") {
      // A bib and a band at the waist.
      blob(ctx, look.accent ?? "#48CAE4", () => ctx.roundRect(-34, -610, 68, 120, 10), 6);
      blob(ctx, look.accent ?? "#48CAE4", () => {
        ctx.moveTo(-76, -500);
        ctx.lineTo(76, -500);
        ctx.lineTo(82, -462);
        ctx.lineTo(-82, -462);
        ctx.closePath();
      }, 6);
    }
  } else {
    const hem = look.outfit === "kurta" ? -330 : -410;
    const flare = look.outfit === "kurta" ? 84 : 70;
    blob(ctx, look.top, () => {
      ctx.moveTo(-60, -630);
      ctx.lineTo(60, -630);
      ctx.lineTo(flare, hem);
      ctx.lineTo(-flare, hem);
      ctx.closePath();
    }, LINE);
    if (look.outfit === "coat") {
      // Lapels and a tie.
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-26, -630);
      ctx.lineTo(4, -540);
      ctx.lineTo(34, -630);
      ctx.moveTo(4, -540);
      ctx.lineTo(6, hem);
      ctx.stroke();
      blob(ctx, look.accent ?? "#E63946", () => {
        ctx.moveTo(-6, -626);
        ctx.lineTo(14, -626);
        ctx.lineTo(20, -560);
        ctx.lineTo(4, -536);
        ctx.lineTo(-12, -560);
        ctx.closePath();
      }, 5);
    } else if (look.outfit === "uniform") {
      // A belt, a pocket and a badge.
      blob(ctx, look.accent ?? "#6B5B3E", () => ctx.rect(-68, hem - 34, 136, 30), 6);
      blob(ctx, "#F9C74F", () => ctx.rect(-10, hem - 36, 26, 34), 5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.strokeRect(14, -580, 36, 40);
      blob(ctx, "#F9C74F", () => circle(ctx, -30, -560, 13), 5);
    } else if (look.outfit === "shirt") {
      ctx.strokeStyle = "rgba(30,27,46,0.35)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(4, -624);
      ctx.lineTo(4, hem + 6);
      ctx.stroke();
    }
  }
  stick(ctx, [[0, -625], [0, -680]], look.skin, 26);

  // The back arm (or left arm when facing the camera).
  const [backE, backH] = front ? armPoseFront(arm, t, -1) : armPose(arm, t, false);
  stick(ctx, [[front ? -50 : -44, -605], backE, backH], look.skin, 16);
  blob(ctx, INK, () => ellipse(ctx, backH[0], backH[1], 22, 26), 0);

  drawHead(ctx, look, mood, talk, pose.shape ?? 0.5, t, front);

  const [frontE, frontH] = front ? armPoseFront(arm, t, 1) : armPose(arm, t, true);
  stick(ctx, [[front ? 50 : 44, -605], frontE, frontH], look.skin, 16);
  blob(ctx, INK, () => ellipse(ctx, frontH[0], frontH[1], 22, 26), 0);
  ctx.restore();
}

function drawHead(ctx: Ctx, look: ThinLook, mood: Mood, talk: number, shape: number, t: number, front = false) {
  const hx = front ? 0 : 10;
  const hy = -830;

  ctx.save();
  if (front && talk > 0.06) {
    ctx.translate(0, hy + 140);
    ctx.rotate(Math.sin(t * 4.2) * 0.024 * Math.min(1, talk * 1.4));
    ctx.translate(0, -(hy + 140));
  }

  // Hair behind the head.
  if (look.style === "pony") {
    blob(ctx, look.hair, () => {
      ctx.moveTo(-90, hy - 110);
      ctx.quadraticCurveTo(-230, hy - 60 + Math.sin(t * 3) * 6, -190, hy + 190);
      ctx.quadraticCurveTo(-150, hy + 60, -120, hy - 40);
      ctx.closePath();
    }, LINE);
  }
  if (look.style === "bun") blob(ctx, look.hair, () => circle(ctx, front ? 0 : hx - 60, front ? hy - 156 : hy - 150, 60), LINE);
  if (look.style === "bob") blob(ctx, look.hair, () => ctx.roundRect(hx - 178, hy - 130, 356, 230, [150, 150, 40, 40]), LINE);
  if (look.style === "long") blob(ctx, look.hair, () => ctx.roundRect(hx - (front ? 168 : 176), hy - 130, front ? 336 : 330, 470, [150, 150, 60, 60]), LINE);
  if (look.style === "braid") {
    for (let k = 4; k >= 0; k--) {
      const sway = Math.sin(t * 2.4 + k * 0.5) * k * 2.5;
      blob(ctx, look.hair, () => ellipse(ctx, hx - 150 - k * 8 + sway, hy + 60 + k * 82, 44 - k * 4, 50), LINE);
    }
    blob(ctx, "#F28482", () => circle(ctx, hx - 182 + Math.sin(t * 2.4 + 2) * 10, hy + 430, 16), 6);
  }
  if (look.style === "pigtails") {
    for (const side of [-1, 1]) {
      const swing = Math.sin(t * 4 + side) * 0.08;
      ctx.save();
      ctx.translate(hx + side * 150, hy - 40);
      ctx.rotate(side * (0.5 + swing));
      blob(ctx, look.hair, () => ellipse(ctx, 0, 70, 52, 95), LINE);
      ctx.restore();
      blob(ctx, "#F28482", () => circle(ctx, hx + side * 148, hy - 40, 18), 6);
    }
  }
  if (look.style === "curly") {
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * (1.02 + (k / 8) * 0.96);
      blob(ctx, look.hair, () => circle(ctx, hx + Math.cos(a) * 150, hy + Math.sin(a) * 150, 50), LINE);
    }
  }
  if (look.style === "spiky") {
    blob(ctx, look.hair, () => {
      ctx.moveTo(hx - 150, hy - 20);
      const spikes: Pt[] = [[-170, -150], [-100, -120], [-90, -215], [-20, -150], [20, -240], [70, -150], [130, -200], [130, -100]];
      for (const [dx, dy] of spikes) ctx.lineTo(hx + dx, hy + dy);
      ctx.lineTo(hx + 140, hy - 40);
      ctx.closePath();
    }, LINE);
  }

  // The ears and the head.
  if (front) {
    for (const side of [-1, 1]) blob(ctx, look.skin, () => circle(ctx, side * 144, hy + 20, 28), LINE);
  } else {
    blob(ctx, look.skin, () => circle(ctx, hx - 128, hy + 20, 30), LINE);
  }
  blob(ctx, look.skin, () => circle(ctx, hx, hy, 150), LINE);

  // A beard along the jaw, inside the head.
  if (look.beard) {
    ctx.save();
    ctx.beginPath();
    circle(ctx, hx, hy, 146);
    ctx.clip();
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.moveTo(hx - 170, hy + 40);
    ctx.quadraticCurveTo(hx + (front ? 0 : 30), hy + 150, hx + 170, hy + (front ? 40 : 30));
    ctx.lineTo(hx + 170, hy + 170);
    ctx.lineTo(hx - 170, hy + 170);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Hair over the top of the head.
  if (look.style === "bald") {
    if (front) {
      for (const side of [-1, 1]) blob(ctx, look.hair, () => ellipse(ctx, side * 132, hy - 34, 24, 52), LINE);
    } else {
      blob(ctx, look.hair, () => {
        ctx.arc(hx, hy, 154, Math.PI * 0.86, Math.PI * 1.22);
        ctx.quadraticCurveTo(hx - 110, hy - 40, hx - 120, hy + 60);
        ctx.closePath();
      }, LINE);
    }
  } else {
    blob(ctx, look.hair, () => {
      if (front) {
        ctx.arc(hx, hy, 154, Math.PI * 0.96, Math.PI * 2.04);
        ctx.quadraticCurveTo(90, hy - 68, 22, hy - 98);
        ctx.quadraticCurveTo(-50, hy - 64, -154, hy);
      } else {
        ctx.arc(hx, hy, 154, Math.PI * 1.0, Math.PI * 1.85);
        ctx.quadraticCurveTo(hx + 20, hy - 90, hx - 60, hy - 70);
        ctx.quadraticCurveTo(hx - 120, hy - 50, hx - 154, hy);
      }
      ctx.closePath();
    }, LINE);
  }
  if (look.hat === "police") {
    const cloth = look.accent ?? "#6B5B3E";
    blob(ctx, cloth, () => {
      ctx.moveTo(hx - 170, hy - 96);
      ctx.quadraticCurveTo(hx - 190, hy - 250, hx + (front ? 0 : 10), hy - 250);
      ctx.quadraticCurveTo(hx + 200, hy - 250, hx + 176, hy - 96);
      ctx.closePath();
    }, LINE);
    blob(ctx, INK, () => (front ? ctx.roundRect(-165, hy - 118, 330, 32, 16) : ctx.roundRect(hx - 150, hy - 118, 400, 34, 17)), 0);
    blob(ctx, "#F9C74F", () => circle(ctx, front ? 0 : hx + 40, hy - 176, 26), 6);
  }
  if (look.hat === "chef") {
    for (const [dx, r] of [[-80, 62], [0, 78], [86, 62]]) blob(ctx, "#FFFFFF", () => circle(ctx, hx + dx, hy - 250, r), LINE);
    blob(ctx, "#FFFFFF", () => ctx.roundRect(hx - 124, hy - 236, 252, 124, 12), LINE);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(hx - 112, hy - 262, 228, 60);
  }
  if (look.hat === "cap") {
    const cap = look.accent ?? "#E76F51";
    blob(ctx, cap, () => {
      ctx.arc(hx, hy, 158, Math.PI * (front ? 1.0 : 1.02), Math.PI * (front ? 2.0 : 1.9));
      ctx.closePath();
    }, LINE);
    blob(ctx, cap, () => (front ? ctx.roundRect(-114, hy - 96, 228, 32, 16) : ctx.roundRect(hx + 60, hy - 96, 190, 34, 17)), LINE);
  }

  // The big eyes and their heavy lids.
  const fx = front ? 0 : hx + 30;
  const eyeXs = [fx - 52, fx + (front ? 52 : 56)];
  const lid = mood === "sleep" ? 1 : mood === "shocked" ? 0.08 : mood === "happy" ? 0.35 : mood === "deadpan" ? 0.6 : mood === "proud" ? 0.55 : mood === "angry" ? 0.5 : 0.42;
  const blink = mood !== "sleep" && mood !== "shocked" && (t * 0.27) % 1 < 0.04;
  for (const [i, ex] of eyeXs.entries()) {
    const ey = hy - 10;
    blob(ctx, "#fff", () => ellipse(ctx, ex, ey, 46, 58), 0);
    const gazeX = front ? 0 : mood === "shocked" ? 0 : 10;
    const gazeY = front ? 4 : 12;
    blob(ctx, INK, () => circle(ctx, ex + gazeX, ey + gazeY, mood === "shocked" ? 7 : front ? 11 : 10), 0);
    blob(ctx, "#fff", () => circle(ctx, ex + gazeX + 4, ey + gazeY - 4, 3.5), 0);
    ctx.save();
    ctx.beginPath();
    ellipse(ctx, ex, ey, 46, 58);
    ctx.clip();
    const tilt = mood === "sad" ? (i ? 14 : -14) : mood === "angry" ? (i ? -18 : 18) : 0;
    const lidY = ey - 58 + 116 * (blink ? 1 : lid);
    ctx.fillStyle = look.lid;
    ctx.beginPath();
    ctx.moveTo(ex - 60, ey - 70);
    ctx.lineTo(ex + 60, ey - 70);
    ctx.lineTo(ex + 60, lidY + tilt);
    ctx.lineTo(ex - 60, lidY - tilt);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(ex - 60, lidY - tilt);
    ctx.lineTo(ex + 60, lidY + tilt);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ellipse(ctx, ex, ey, 46, 58);
    ctx.stroke();
    if (look.lashes) {
      ctx.lineWidth = 5;
      const side = i ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const a = -Math.PI / 2 + side * (0.7 + k * 0.25);
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(a) * 46, ey + Math.sin(a) * 58);
        ctx.lineTo(ex + Math.cos(a) * 64, ey + Math.sin(a) * 74);
        ctx.stroke();
      }
    }
    if (mood === "sad") {
      const drop = ((t * 0.9 + i * 0.4) % 1) * 90;
      blob(ctx, "#8FD8FF", () => ellipse(ctx, ex + (i ? 30 : -30), ey + 60 + drop, 9, 14), 4);
    }
  }
  if (look.glasses) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    for (const ex of eyeXs) {
      ctx.beginPath();
      circle(ctx, ex, hy - 10, 66);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(eyeXs[0] + 66, hy - 14);
    ctx.lineTo(eyeXs[1] - 66, hy - 14);
    ctx.moveTo(eyeXs[0] - 66, hy - 14);
    ctx.lineTo(hx - 144, hy - (front ? 14 : 24));
    if (front) {
      ctx.moveTo(eyeXs[1] + 66, hy - 14);
      ctx.lineTo(144, hy - 14);
    }
    ctx.stroke();
  }
  if (look.shades) {
    for (const ex of eyeXs) blob(ctx, "#15131F", () => ctx.roundRect(ex - 62, hy - 58, 124, 92, [18, 18, 44, 44]), 6);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(eyeXs[0] + 60, hy - 30);
    ctx.lineTo(eyeXs[1] - 60, hy - 30);
    ctx.moveTo(eyeXs[0] - 60, hy - 30);
    ctx.lineTo(hx - 144, hy - 30);
    if (front) {
      ctx.moveTo(eyeXs[1] + 60, hy - 30);
      ctx.lineTo(144, hy - 30);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 6;
    for (const ex of eyeXs) {
      ctx.beginPath();
      ctx.moveTo(ex - 36, hy - 34);
      ctx.lineTo(ex - 14, hy - 44);
      ctx.stroke();
    }
  }
  if (look.earrings) {
    if (front) {
      for (const side of [-1, 1]) blob(ctx, "#F9C74F", () => circle(ctx, side * 146, hy + 62, 13), 5);
    } else {
      blob(ctx, "#F9C74F", () => circle(ctx, hx - 134, hy + 62, 13), 5);
    }
  }
  if (look.freckles) {
    ctx.fillStyle = "rgba(160,90,60,0.7)";
    for (const [dx, dy] of [[-70, 70], [-52, 82], [-86, 86], [70, 70], [52, 82], [86, 86]]) {
      ctx.beginPath();
      circle(ctx, fx + dx, hy + dy, 5);
      ctx.fill();
    }
  }
  if (look.bindi) blob(ctx, "#D62828", () => circle(ctx, fx + (front ? 0 : 2), hy - 96, 9), 0);

  // Brows.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const [i, ex] of eyeXs.entries()) {
    const lift = mood === "shocked" ? 26 : mood === "angry" ? -14 : 0;
    const tilt = mood === "sad" ? (i ? -12 : 12) : mood === "angry" ? (i ? 16 : -16) : 0;
    ctx.beginPath();
    ctx.moveTo(ex - 26, hy - 90 - lift + tilt);
    ctx.lineTo(ex + 26, hy - 90 - lift - tilt);
    ctx.stroke();
  }
  // Nose.
  ctx.beginPath();
  if (front) ctx.arc(0, hy + 56, 9, Math.PI * 0.15, Math.PI * 0.85);
  else ctx.arc(fx + 10, hy + 62, 10, -Math.PI * 0.3, Math.PI * 0.6);
  ctx.stroke();

  // Mouth: opens with the voice's loudness, widens with its brightness.
  const mx = front ? 0 : fx + 8;
  const my = hy + 100;
  if (look.moustache) {
    ctx.strokeStyle = look.hair === "#E5E5E5" ? "#BDBDBD" : look.hair;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(mx - 40, my - 14);
    ctx.quadraticCurveTo(mx, my - 34, mx + 40, my - 14);
    ctx.stroke();
    ctx.strokeStyle = INK;
  }
  if (talk > 0.06) {
    const open = 8 + 34 * talk;
    const wide = 14 + 12 * shape + 5 * talk;
    blob(ctx, "#5C1424", () => ellipse(ctx, mx, my + open * 0.15, wide, open / 2), 6);
    if (talk > 0.45) {
      ctx.save();
      ctx.beginPath();
      ellipse(ctx, mx, my + open * 0.15, wide - 3, open / 2 - 3);
      ctx.clip();
      ctx.fillStyle = "#E5707E";
      ctx.beginPath();
      ellipse(ctx, mx, my + open * 0.55, wide * 0.7, open * 0.3);
      ctx.fill();
      ctx.restore();
    }
  } else if (mood === "shocked") {
    blob(ctx, "#5C1424", () => ellipse(ctx, mx, my + 4, 14, 22), 6);
  } else {
    ctx.lineWidth = 7;
    ctx.beginPath();
    if (mood === "happy" || mood === "proud") ctx.arc(mx, my - 18, 26, Math.PI * 0.2, Math.PI * 0.8);
    else if (mood === "sad" || mood === "angry") ctx.arc(mx, my + 20, 20, Math.PI * 1.2, Math.PI * 1.8);
    else {
      ctx.moveTo(mx - 18, my);
      ctx.lineTo(mx + 18, my);
    }
    ctx.stroke();
  }
  ctx.restore();
}