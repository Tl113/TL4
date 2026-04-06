import React, { useEffect, useRef, useState } from 'react';
import p5 from 'p5';
import { Download, RefreshCw, Info, Volume2, VolumeX, Sparkles } from 'lucide-react';

// Web Audio Engine for Procedural Music
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private growthGain: GainNode | null = null;
  private delay: DelayNode | null = null;
  private feedback: GainNode | null = null;
  private isStarted = false;
  private currentRootIndex = 0;
  private timer: any = null;
  private stopTimeout: any = null;

  async start() {
    if (this.stopTimeout) {
      clearTimeout(this.stopTimeout);
      this.stopTimeout = null;
    }

    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (!this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.setValueAtTime(0, this.ctx.currentTime);
      this.ambientGain.connect(this.masterGain);

      this.growthGain = this.ctx.createGain();
      this.growthGain.gain.setValueAtTime(0.4, this.ctx.currentTime);
      this.growthGain.connect(this.masterGain);
      
      this.delay = this.ctx.createDelay(2.0);
      this.delay.delayTime.value = 0.4;
      
      this.feedback = this.ctx.createGain();
      this.feedback.gain.value = 0.5;

      this.ambientGain.connect(this.delay);
      this.delay.connect(this.feedback);
      this.feedback.connect(this.delay);
      this.delay.connect(this.masterGain);
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.linearRampToValueAtTime(1.0, now + 0.1);

    // Lower ambient volume during growth phase
    this.ambientGain!.gain.cancelScheduledValues(now);
    this.ambientGain!.gain.linearRampToValueAtTime(0.05, now + 0.2);

    if (!this.isStarted) {
      this.isStarted = true;
      this.scheduleNotes();
    }
    this.triggerTransition();
  }

  setAmbientFull() {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.linearRampToValueAtTime(0.25, now + 1.0);
  }

  async triggerTransition() {
    if (!this.ctx || !this.masterGain || !this.isStarted) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const now = this.ctx.currentTime;
    
    // Play a bright triad to signal new pattern
    const freqs = [523.25, 659.25, 783.99]; 
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const env = this.ctx!.createGain();
      
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(0.15, now + 0.02 + i * 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
      
      osc.connect(env);
      env.connect(this.growthGain!);
      
      osc.start(now);
      osc.stop(now + 0.8);
    });
  }

  private scheduleNotes() {
    if (!this.ctx || !this.ambientGain || !this.isStarted) return;

    const playNote = () => {
      if (!this.ctx || !this.ambientGain || !this.isStarted) return;
      
      const now = this.ctx.currentTime;
      const cMajor = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25];
      const rootIdx = Math.floor(Math.random() * (cMajor.length - 4));
      
      const chord = [cMajor[rootIdx], cMajor[rootIdx + 2], cMajor[rootIdx + 4]];

      chord.forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        const env = this.ctx!.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(0.1, now + 0.5 + i * 0.2);
        env.gain.exponentialRampToValueAtTime(0.001, now + 3.0);

        osc.connect(env);
        env.connect(this.ambientGain!);

        osc.start(now);
        osc.stop(now + 3.0);
      });

      this.timer = setTimeout(playNote, Math.random() * 3000 + 2000);
    };

    playNote();
  }

  async playGrowthNote(freq: number, vol: number = 0.1) {
    if (!this.ctx || !this.growthGain || !this.isStarted) return;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    
    // Very sharp "pluck" envelope for beat-hitting
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(vol, now + 0.005); 
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.15); 
    
    osc.connect(env);
    env.connect(this.growthGain);
    
    osc.start(now);
    osc.stop(now + 0.15);
  }

  stop(hard: boolean = false) {
    if (this.ctx && this.masterGain && this.isStarted) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(0, now + 0.5);
      clearTimeout(this.timer);
      
      if (hard) {
        const currentCtx = this.ctx;
        this.stopTimeout = setTimeout(() => {
          if (currentCtx.state !== 'closed') {
            currentCtx.close();
          }
          this.isStarted = false;
          this.ctx = null;
          this.masterGain = null;
          this.ambientGain = null;
          this.growthGain = null;
        }, 600);
      } else {
        this.isStarted = false;
      }
    }
  }

  get isActive() {
    return this.isStarted;
  }
}

const P5Canvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [p5Instance, setP5Instance] = useState<p5 | null>(null);
  const [isAudioEnabled, setIsAudioEnabled] = useState(false);
  const isAudioEnabledRef = useRef(false);
  const soundEngineRef = useRef<SoundEngine | null>(null);

  useEffect(() => {
    isAudioEnabledRef.current = isAudioEnabled;
  }, [isAudioEnabled]);

  useEffect(() => {
    soundEngineRef.current = new SoundEngine();
    return () => {
      soundEngineRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const sketch = (p: p5) => {
      const colors = ["#f2eb8a", "#fed000", "#fc8405", "#ed361a", "#e2f0f3", "#b3dce0", "#4464a1", "#203051", "#ffc5c7", "#f398c3", "#cf3895", "#6d358a", "#06b4b0", "#4b8a5f"];
      
      class Walker {
        x: number; y: number; step: number; size: number;
        color1: p5.Color; color2: p5.Color; rad: number; w: number; shape: string;
        life: number;

        constructor(x: number, y: number, step: number) {
          this.x = x; this.y = y; this.step = step;
          this.size = this.step / p.random(1, 3);
          this.color1 = generateColor(1);
          this.color2 = generateColor(1);
          this.rad = this.step / 3;
          this.w = p.random(5, 25); // Bolder, consistent thickness
          this.shape = p.random(["line", "point"]);
          this.life = p.random(40, 100); // Longer movement duration
        }

        update(pg: p5.Graphics) {
          if (this.life <= 0) return false;
          
          const oldX = this.x; const oldY = this.y;
          this.x += this.step * p.random([-1, 0, 1]);
          this.y += this.step * p.random([-1, 0, 1]);
          
          pg.strokeWeight(this.w);
          pg.stroke(this.color2);
          
          if (this.shape === "line") {
            pg.line(oldX, oldY, this.x, this.y);
            pg.strokeWeight(this.w / 2);
            pg.stroke(this.color1);
            pg.line(oldX, oldY, this.x, this.y);
          } else {
            pg.fill(this.color2); pg.noStroke();
            pg.circle(this.x, this.y, this.rad);
            pg.fill(this.color1); pg.circle(this.x, this.y, this.rad / 2);
          }
          
          this.life--;
          return true;
        }
      }

      class GridCell {
        x: number; y: number; size: number; pg: p5.Graphics; walkers: Walker[] = [];
        delay: number = 0;
        soundTriggered: boolean = false;
        constructor(x: number, y: number, size: number, targetPoints: {x: number, y: number}[], delay: number) {
          this.x = x; this.y = y; this.size = size;
          this.delay = delay;
          this.pg = p.createGraphics(p.width / 4, p.height / 4);
          this.pg.imageMode(p.CENTER);
          this.pg.colorMode(p.HSB, 360, 100, 100, 100);
          this.initWalkers(targetPoints);
        }
        initWalkers(targetPoints: {x: number, y: number}[]) {
          this.walkers = []; this.pg.clear(0, 0, 0, 0);
          // Scale global target points to local graphics buffer
          const localPoints = targetPoints.filter(pt => 
            pt.x >= this.x - this.size && pt.x <= this.x + this.size &&
            pt.y >= this.y - this.size && pt.y <= this.y + this.size
          );

          localPoints.forEach(pt => {
            if (p.random() > 0.6) {
              // Map global canvas coords to local buffer coords
              const lx = (pt.x - this.x) * 2 + this.pg.width/2;
              const ly = (pt.y - this.y) * 2 + this.pg.height/2;
              this.walkers.push(new Walker(lx, ly, p.random([5, 10, 15])));
            }
          });
        }
        update(currentFrame: number, onStart?: () => void) {
          if (currentFrame < this.delay) return false;
          if (!this.soundTriggered) {
            this.soundTriggered = true;
            if (onStart) onStart();
          }
          let active = false;
          for (let i = 0; i < this.walkers.length; i++) {
            const moved = this.walkers[i].update(this.pg);
            if (moved) active = true;
          }
          return active;
        }
        display() {
          p.push(); 
          p.translate(this.x, this.y); 
          
          // Visual "pop" when first triggered
          if (this.soundTriggered && p.frameCount - (animationStartFrame + this.delay) < 10) {
            p.stroke(100, 50);
            p.strokeWeight(2);
            p.noFill();
            p.square(0, 0, this.size * 1.4);
          }

          p.scale(0.55); 
          p.image(this.pg, 0, 0); 
          p.pop();
          
          p.stroke(100, 15); 
          p.strokeWeight(0.5); 
          p.noFill(); 
          p.square(this.x, this.y, this.size * 1.35);
        }
      }

      let grid: GridCell[] = [];
      let isAnimating = false;
      let framesSinceFinished = 0;
      let animationStartFrame = 0;
      let growthCenter = { x: 500, y: 500 };
      let currentTheme = "";
      let maskBuffer: p5.Graphics;

      const generateColor = (scale: number): p5.Color => {
        const temp = p.color(colors[p.floor(p.random(0, colors.length))]);
        return p.color(p.hue(temp) + p.randomGaussian() * scale, p.saturation(temp) + p.randomGaussian() * scale, p.brightness(temp) + p.randomGaussian() * scale, 100);
      };

      const drawShapeMask = (type: string) => {
        maskBuffer.resetMatrix();
        maskBuffer.background(0);
        maskBuffer.fill(255);
        maskBuffer.noStroke();
        const w = maskBuffer.width;
        const h = maskBuffer.height;

        if (type === "heart") {
          maskBuffer.translate(w/2, h/2 + h*0.05);
          maskBuffer.beginShape();
          for (let a = 0; a < p.TWO_PI; a += 0.1) {
            const r = w * 0.025;
            const x = r * 16 * Math.pow(Math.sin(a), 3);
            const y = -r * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
            maskBuffer.vertex(x, y);
          }
          maskBuffer.endShape(p.CLOSE);
        } else if (type === "star") {
          maskBuffer.translate(w/2, h/2);
          maskBuffer.rotate(-p.HALF_PI);
          maskBuffer.beginShape();
          for (let i = 0; i < 10; i++) {
            let angle = p.TWO_PI * i / 10;
            let r = (i % 2 === 0) ? w * 0.4 : w * 0.15;
            maskBuffer.vertex(r * Math.cos(angle), r * Math.sin(angle));
          }
          maskBuffer.endShape(p.CLOSE);
        } else if (type === "circle") {
          maskBuffer.circle(w/2, h/2, w * 0.75);
        } else if (type === "triangle") {
          maskBuffer.translate(w/2, h/2 + h*0.05);
          maskBuffer.beginShape();
          for (let i = 0; i < 3; i++) {
            let angle = p.TWO_PI * i / 3 - p.HALF_PI;
            maskBuffer.vertex(w * 0.45 * Math.cos(angle), w * 0.45 * Math.sin(angle));
          }
          maskBuffer.endShape(p.CLOSE);
        }
      };

      p.setup = () => {
        const canvas = p.createCanvas(1000, 1000);
        canvas.style('max-width', '100%');
        canvas.style('height', 'auto');
        canvas.style('border-radius', '0.5rem');
        p.colorMode(p.HSB, 360, 100, 100, 100);
        p.ellipseMode(p.CENTER); p.imageMode(p.CENTER); p.rectMode(p.CENTER);
        
        maskBuffer = p.createGraphics(500, 500);
        maskBuffer.pixelDensity(1); // Ensure consistent pixel mapping
        initGrid();
        (p as any).resetArt = initGrid;
      };

      const initGrid = async () => {
        const themes = ["heart", "star", "circle", "triangle"];
        // Filter out the current theme to avoid repetition
        const availableThemes = themes.filter(t => t !== currentTheme);
        const theme = p.random(availableThemes);
        currentTheme = theme;
        
        drawShapeMask(theme);
        
        // Sample points from mask
        const targetPoints: {x: number, y: number}[] = [];
        maskBuffer.loadPixels();
        for (let x = 0; x < maskBuffer.width; x += 4) {
          for (let y = 0; y < maskBuffer.height; y += 4) {
            const index = (x + y * maskBuffer.width) * 4;
            if (maskBuffer.pixels[index] > 128) {
              targetPoints.push({
                x: p.map(x, 0, maskBuffer.width, 0, p.width),
                y: p.map(y, 0, maskBuffer.height, 0, p.height)
              });
            }
          }
        }

        grid = [];
        const mySize = 100;
        p.randomSeed(p.floor(p.random(1000000)));
        animationStartFrame = p.frameCount;
        
        // Randomize growth center each time
        growthCenter = { 
          x: p.random(p.width * 0.2, p.width * 0.8), 
          y: p.random(p.height * 0.2, p.height * 0.8) 
        };

        for (let xx = mySize / 0.8; xx < p.width - mySize / 2; xx += mySize * 1.5) {
          for (let yy = mySize / 0.8; yy < p.height - mySize / 2; yy += mySize * 1.5) {
            const d = p.dist(xx, yy, growthCenter.x, growthCenter.y);
            // Quantize delay to create a "stepped" rhythmic effect (every 10 frames for clearer beats)
            const rawDelay = p.map(d, 0, 800, 0, 450);
            const delay = p.floor(rawDelay / 10) * 10; 
            grid.push(new GridCell(xx, yy, mySize, targetPoints, delay));
          }
        }
        isAnimating = true;
        framesSinceFinished = 0;
        if (isAudioEnabledRef.current && soundEngineRef.current) {
          soundEngineRef.current.start();
        }
      };

      p.draw = () => {
        p.background(0);
        let anyActive = false;
        const currentAnimFrame = p.frameCount - animationStartFrame;
        
        const pentatonic = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25];

        for (const cell of grid) {
          const cellActive = cell.update(currentAnimFrame, () => {
            if (isAudioEnabledRef.current && soundEngineRef.current) {
              // Play a punchy note when a cell starts growing
              const noteIdx = Math.floor(p.map(cell.y, 0, p.height, 0, pentatonic.length - 1));
              const freq = pentatonic[noteIdx];
              soundEngineRef.current.playGrowthNote(freq, 0.12);
            }
          });
          if (cellActive) anyActive = true;
          cell.display();
        }

        if (!anyActive && isAnimating) {
          framesSinceFinished++;
          if (framesSinceFinished > 15) {
            isAnimating = false;
            if (soundEngineRef.current && soundEngineRef.current.isActive) {
              soundEngineRef.current.setAmbientFull();
            }
          }
        }
      };
    };

    const instance = new p5(sketch, containerRef.current);
    setP5Instance(instance);
    return () => instance.remove();
  }, []);

  const toggleAudio = () => {
    if (!isAudioEnabled) {
      soundEngineRef.current?.start();
      setIsAudioEnabled(true);
    } else {
      soundEngineRef.current?.stop(true); // Hard stop to clear resources
      setIsAudioEnabled(false);
      // Re-initialize for next start
      soundEngineRef.current = new SoundEngine();
    }
  };

  const handleDownload = () => p5Instance?.saveCanvas('generative-art', 'png');

  const handleRefresh = () => {
    if (p5Instance && (p5Instance as any).resetArt) {
      (p5Instance as any).resetArt();
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-950 p-4 md:p-8">
      <div className="max-w-4xl w-full bg-neutral-900 rounded-3xl shadow-[0_32px_64px_-12px_rgba(0,0,0,0.5)] overflow-hidden border border-neutral-800">
        <div className="p-8 border-b border-neutral-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-neutral-900/80 backdrop-blur-md sticky top-0 z-10">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-white tracking-tight flex items-center gap-2">
              Walker Grid <span className="text-xs font-mono bg-neutral-800 px-2 py-1 rounded text-neutral-400">v2.0</span>
            </h1>
            <p className="text-neutral-400 text-sm font-medium flex items-center gap-1.5">
              <Sparkles size={14} className="text-amber-400" />
              Generative art with procedural audio
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button 
              onClick={toggleAudio}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl transition-all text-sm font-bold shadow-sm ${
                isAudioEnabled 
                ? 'bg-amber-500 text-white hover:bg-amber-600' 
                : 'bg-neutral-800 border border-neutral-700 text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {isAudioEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              {isAudioEnabled ? 'Audio On' : 'Audio Off'}
            </button>
            <button 
              onClick={handleDownload}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-neutral-800 border border-neutral-700 text-neutral-200 rounded-xl hover:bg-neutral-700 active:scale-95 transition-all text-sm font-bold shadow-sm"
            >
              <Download size={18} />
              Save
            </button>
            <button 
              onClick={handleRefresh}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-white text-neutral-900 rounded-xl hover:bg-neutral-100 active:scale-95 transition-all text-sm font-bold shadow-sm"
            >
              <RefreshCw size={18} />
              Regenerate
            </button>
          </div>
        </div>
        
        <div className="p-4 sm:p-8 bg-black">
          <div 
            ref={containerRef} 
            className="flex justify-center items-center bg-black rounded-2xl shadow-2xl border border-neutral-800 aspect-square overflow-hidden cursor-pointer group relative"
            onClick={handleRefresh}
          >
            <div className="absolute inset-0 bg-white/0 group-hover:bg-white/5 transition-colors flex items-center justify-center">
              <span className="opacity-0 group-hover:opacity-100 bg-white/90 backdrop-blur px-4 py-2 rounded-full text-xs font-bold text-neutral-900 shadow-xl transition-all translate-y-2 group-hover:translate-y-0">
                Click to Regenerate
              </span>
            </div>
          </div>
        </div>

        <div className="px-8 py-6 bg-neutral-900 border-t border-neutral-800">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Algorithm</h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                Independent <span className="font-semibold text-white">Random Walkers</span> rendered in a grid of graphics buffers.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-2">
                Audio <Volume2 size={12} className="text-amber-500" />
              </h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                <span className="font-semibold text-white">Free & Procedural</span>. Real-time synthesis using Web Audio API oscillators.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-widest">Tech</h3>
              <p className="text-sm text-neutral-400 leading-relaxed">
                Built with <span className="font-semibold text-white">p5.js</span> for visuals and browser-native Audio API for sound.
              </p>
            </div>
          </div>
        </div>
      </div>
      
      <div className="mt-12 flex flex-col items-center gap-4">
        <p className="text-neutral-600 text-[10px] font-bold uppercase tracking-[0.2em]">
          Generative Art Studio • 2026
        </p>
      </div>
    </div>
  );
};

export default P5Canvas;
