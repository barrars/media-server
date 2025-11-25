const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * Wrapper for the generate_subtitles.py script.
 */
class SubtitleGenerator {
    constructor(options = {}) {
        this.venvPath = options.venvPath || path.join(process.cwd(), '.venv-stable-ts');
        this.scriptPath = options.scriptPath || path.join(process.cwd(), 'scripts', 'generate_subtitles.py');
        this.outputDir = options.outputDir || path.join(process.cwd(), 'subtitles');
        this.pythonPath = path.join(this.venvPath, 'bin', 'python');
    }

    /**
     * Generate subtitles for a video file.
     * @param {string} inputPath - Absolute path to the video file.
     * @param {object} opts - Additional options (model, device, force).
     * @returns {Promise<string>} - Path to the generated SRT file.
     */
    generate(inputPath, opts = {}) {
        return new Promise((resolve, reject) => {
            if (!fs.existsSync(inputPath)) {
                return reject(new Error(`Input file not found: ${inputPath}`));
            }

            const args = [
                this.scriptPath,
                inputPath,
                '--venv', this.venvPath,
                '--output-dir', this.outputDir
            ];

            if (opts.model) args.push('--model', opts.model);
            if (opts.device) args.push('--device', opts.device);
            if (opts.force) args.push('--force');
            if (opts.debug) args.push('--debug');

            console.log(`[SubtitleGenerator] Spawning: ${this.pythonPath} ${args.join(' ')}`);

            const process = spawn(this.pythonPath, args);

            let stdout = '';
            let stderr = '';

            process.stdout.on('data', (data) => {
                const str = data.toString();
                stdout += str;
                console.log(`[SubtitleGenerator] ${str.trim()}`);
            });

            process.stderr.on('data', (data) => {
                const str = data.toString();
                stderr += str;
                console.error(`[SubtitleGenerator] ${str.trim()}`);
            });

            process.on('close', (code) => {
                if (code === 0) {
                    // Calculate expected output path
                    const filename = path.basename(inputPath, path.extname(inputPath)) + '.srt';
                    const srtPath = path.join(this.outputDir, filename);
                    resolve(srtPath);
                } else {
                    reject(new Error(`Subtitle generation failed with code ${code}. Stderr: ${stderr}`));
                }
            });
        });
    }
}

module.exports = new SubtitleGenerator();
module.exports.SubtitleGenerator = SubtitleGenerator;
