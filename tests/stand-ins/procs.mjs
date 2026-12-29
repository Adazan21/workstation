// A made-up Procs.exe: prints one small reading, then waits until its input closes, like the real one.
console.log(JSON.stringify({ t: 'tick', at: Date.now(), dt: 1500, n: 8, fg: 0, prev: 0, shell: 0, p: [[4242, 1, 'fake.exe', 1, 1e6, 0, 0, Date.now() - 1e6, 10, 1, -1]], w: {} }))
process.stdin.resume(); process.stdin.on('end', () => process.exit(0))
