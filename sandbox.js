// sandbox.js - Runs the coding-challenge answer against real test cases.
// This page is sandboxed: it can run user code, but it has no access to the
// extension APIs or to the shopping page.

const TESTS = {
    reverseString: [
        { args: ["hello"], expected: "olleh" },
        { args: ["Friction"], expected: "noitcirF" },
        { args: ["a b c"], expected: "c b a" },
        { args: [""], expected: "" }
    ],
    sumArray: [
        { args: [[1, 2, 3]], expected: 6 },
        { args: [[10, -5, 7]], expected: 12 },
        { args: [[42]], expected: 42 },
        { args: [[]], expected: 0 }
    ],
    countVowels: [
        { args: ["hello"], expected: 2 },
        { args: ["AEIOU"], expected: 5 },
        { args: ["rhythm"], expected: 0 },
        { args: ["Friction Pay"], expected: 4 }
    ],
    findMax: [
        { args: [[3, 9, 2]], expected: 9 },
        { args: [[-4, -2, -8]], expected: -2 },
        { args: [[7]], expected: 7 },
        { args: [[5, 5, 1]], expected: 5 }
    ],
    isPalindrome: [
        { args: ["racecar"], expected: true },
        { args: ["Level"], expected: true },
        { args: ["hello"], expected: false },
        { args: ["ab"], expected: false }
    ]
};

function runTests(code, names) {
    const exportList = names
        .map(n => `${n}: typeof ${n} === "function" ? ${n} : undefined`)
        .join(",\n");

    let fns;
    try {
        fns = new Function(`"use strict";\n${code}\nreturn {\n${exportList}\n};`)();
    } catch (err) {
        return { passed: false, message: `Your code has an error: ${err.message}` };
    }

    let total = 0;
    for (const name of names) {
        if (typeof fns[name] !== "function") {
            return { passed: false, message: `Define a function called ${name}.` };
        }
        for (const test of TESTS[name]) {
            total++;
            let result;
            try {
                // Pass copies so the answer can't change the test data.
                result = fns[name](...structuredClone(test.args));
            } catch (err) {
                return { passed: false, message: `${name} crashed: ${err.message}` };
            }
            if (result !== test.expected) {
                return {
                    passed: false,
                    message: `${name}(${JSON.stringify(test.args[0])}) returned ` +
                        `${JSON.stringify(result)}, expected ${JSON.stringify(test.expected)}.`
                };
            }
        }
    }
    return { passed: true, message: `All ${total} tests passed!` };
}

window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "friction-pay-run") return;
    if (typeof data.code !== "string" || !Array.isArray(data.names)) return;

    const names = data.names.filter(n => Object.prototype.hasOwnProperty.call(TESTS, n));
    const result = names.length
        ? runTests(data.code, names)
        : { passed: false, message: "Unknown challenge." };

    event.source.postMessage({ type: "friction-pay-result", id: data.id, ...result }, "*");
});
