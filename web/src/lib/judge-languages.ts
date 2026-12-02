export type LocalRunnerLanguage = "python" | "cpp" | "javascript" | "c";

export interface JudgeLanguageOption {
  value: string;
  label: string;
  localRunner?: LocalRunnerLanguage;
  matchTerms: string[];
  starterCode: string;
}

const DEFAULT_TEMPLATES = {
  python: "import sys\n\ndef solve():\n    data = sys.stdin.read().strip().split()\n    if not data:\n        return\n    # Write your solution here\n\nif __name__ == '__main__':\n    solve()\n",
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    // Write your solution here\n    return 0;\n}\n",
  c: "#include <stdio.h>\n\nint main(void) {\n    // Write your solution here\n    return 0;\n}\n",
  javascript: "'use strict';\nconst fs = require('fs');\n\nfunction solve() {\n  const input = fs.readFileSync(0, 'utf8').trim();\n  if (!input) return;\n  // Write your solution here\n}\n\nsolve();\n",
  java: "import java.io.*;\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n        // Write your solution here\n    }\n}\n",
  rust: "use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    // Write your solution here\n}\n",
  go: "package main\n\nimport (\n\t\"bufio\"\n\t\"os\"\n)\n\nfunc main() {\n\t_ = bufio.NewReader(os.Stdin)\n\t// Write your solution here\n}\n",
  kotlin: "import java.util.Scanner\n\nfun main() {\n    val sc = Scanner(System.`in`)\n    // Write your solution here\n}\n",
  csharp: "using System;\n\npublic class Program {\n    public static void Main() {\n        // Write your solution here\n    }\n}\n",
  ruby: "input = STDIN.read.split\n# Write your solution here\n",
  php: "<?php\n$input = stream_get_contents(STDIN);\n// Write your solution here\n",
  typescript: "import * as fs from 'fs';\nconst input = fs.readFileSync(0, 'utf8').trim();\n// Write your solution here\n",
};

const JUDGE_LANGUAGES: Record<string, JudgeLanguageOption[]> = {
  leetcode: [
    { value: "cpp", label: "C++", localRunner: "cpp", matchTerms: ["C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "python3", label: "Python3", localRunner: "python", matchTerms: ["Python3"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "python", label: "Python", localRunner: "python", matchTerms: ["Python"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "java", label: "Java", matchTerms: ["Java"], starterCode: DEFAULT_TEMPLATES.java },
    { value: "javascript", label: "JavaScript", localRunner: "javascript", matchTerms: ["JavaScript"], starterCode: DEFAULT_TEMPLATES.javascript },
    { value: "typescript", label: "TypeScript", matchTerms: ["TypeScript"], starterCode: DEFAULT_TEMPLATES.typescript },
    { value: "c", label: "C", localRunner: "c", matchTerms: ["C"], starterCode: DEFAULT_TEMPLATES.c },
    { value: "csharp", label: "C#", matchTerms: ["C#"], starterCode: DEFAULT_TEMPLATES.csharp },
    { value: "go", label: "Go", matchTerms: ["Go"], starterCode: DEFAULT_TEMPLATES.go },
    { value: "rust", label: "Rust", matchTerms: ["Rust"], starterCode: DEFAULT_TEMPLATES.rust },
    { value: "kotlin", label: "Kotlin", matchTerms: ["Kotlin"], starterCode: DEFAULT_TEMPLATES.kotlin },
    { value: "swift", label: "Swift", matchTerms: ["Swift"], starterCode: "// Write your solution here\n" },
    { value: "ruby", label: "Ruby", matchTerms: ["Ruby"], starterCode: DEFAULT_TEMPLATES.ruby },
    { value: "php", label: "PHP", matchTerms: ["PHP"], starterCode: DEFAULT_TEMPLATES.php },
    { value: "dart", label: "Dart", matchTerms: ["Dart"], starterCode: "void main() {\n  // Write your solution here\n}\n" },
    { value: "scala", label: "Scala", matchTerms: ["Scala"], starterCode: "object Solution {\n  // Write your solution here\n}\n" },
  ],
  codeforces: [
    { value: "cpp20", label: "GNU G++20 13.2 (64 bit)", localRunner: "cpp", matchTerms: ["G++20", "C++20", "G++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "cpp17", label: "GNU G++17 7.3.0", localRunner: "cpp", matchTerms: ["G++17", "C++17", "G++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "python3", label: "Python 3.8.10", localRunner: "python", matchTerms: ["Python 3"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "pypy3", label: "PyPy 3.10 (7.3.15, 64bit)", localRunner: "python", matchTerms: ["PyPy 3"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "c11", label: "GNU GCC C11 5.1.0", localRunner: "c", matchTerms: ["GCC C11", "GNU C"], starterCode: DEFAULT_TEMPLATES.c },
    { value: "java21", label: "Java 21 64bit", matchTerms: ["Java 21", "Java"], starterCode: DEFAULT_TEMPLATES.java },
    { value: "java17", label: "Java 17 64bit", matchTerms: ["Java 17", "Java"], starterCode: DEFAULT_TEMPLATES.java },
    { value: "nodejs", label: "Node.js 15.8.0 (64bit)", localRunner: "javascript", matchTerms: ["Node.js", "JavaScript"], starterCode: DEFAULT_TEMPLATES.javascript },
    { value: "rust", label: "Rust 1.75.0 (2021)", matchTerms: ["Rust"], starterCode: DEFAULT_TEMPLATES.rust },
    { value: "go", label: "Go 1.21.6", matchTerms: ["Go"], starterCode: DEFAULT_TEMPLATES.go },
    { value: "kotlin", label: "Kotlin 1.9.21", matchTerms: ["Kotlin"], starterCode: DEFAULT_TEMPLATES.kotlin },
    { value: "csharp", label: "C# 10, .NET SDK 6.0", matchTerms: ["C#"], starterCode: DEFAULT_TEMPLATES.csharp },
    { value: "ruby", label: "Ruby 3.2.2", matchTerms: ["Ruby"], starterCode: DEFAULT_TEMPLATES.ruby },
    { value: "php", label: "PHP 8.1.7", matchTerms: ["PHP"], starterCode: DEFAULT_TEMPLATES.php },
    { value: "haskell", label: "Haskell GHC 8.10.7", matchTerms: ["Haskell"], starterCode: "main :: IO ()\nmain = return ()\n" },
  ],
  cses: [
    { value: "cpp20", label: "C++ (C++20)", localRunner: "cpp", matchTerms: ["C++20", "C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "cpp17", label: "C++ (C++17)", localRunner: "cpp", matchTerms: ["C++17", "C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "cpp11", label: "C++ (C++11)", localRunner: "cpp", matchTerms: ["C++11", "C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "python3", label: "Python3", localRunner: "python", matchTerms: ["Python3"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "pypy3", label: "PyPy3", localRunner: "python", matchTerms: ["PyPy3"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "java", label: "Java", matchTerms: ["Java"], starterCode: DEFAULT_TEMPLATES.java },
    { value: "rust", label: "Rust", matchTerms: ["Rust"], starterCode: DEFAULT_TEMPLATES.rust },
    { value: "nodejs", label: "Node.js", localRunner: "javascript", matchTerms: ["Node.js"], starterCode: DEFAULT_TEMPLATES.javascript },
    { value: "c", label: "C", localRunner: "c", matchTerms: ["C"], starterCode: DEFAULT_TEMPLATES.c },
    { value: "haskell", label: "Haskell", matchTerms: ["Haskell"], starterCode: "main :: IO ()\nmain = return ()\n" },
    { value: "ruby", label: "Ruby", matchTerms: ["Ruby"], starterCode: DEFAULT_TEMPLATES.ruby },
    { value: "scala", label: "Scala", matchTerms: ["Scala"], starterCode: "object Main extends App {\n}\n" },
  ],
  atcoder: [
    { value: "cpp20", label: "C++ 20 (gcc 12.2)", localRunner: "cpp", matchTerms: ["C++ 20", "C++20", "C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "cpp23", label: "C++ 23 (gcc 12.2)", localRunner: "cpp", matchTerms: ["C++ 23", "C++23", "C++"], starterCode: DEFAULT_TEMPLATES.cpp },
    { value: "python3", label: "Python (CPython 3.11.4)", localRunner: "python", matchTerms: ["CPython", "Python"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "pypy3", label: "PyPy (PyPy3 3.10)", localRunner: "python", matchTerms: ["PyPy"], starterCode: DEFAULT_TEMPLATES.python },
    { value: "java", label: "Java (OpenJDK 17)", matchTerms: ["Java"], starterCode: DEFAULT_TEMPLATES.java },
    { value: "javascript", label: "JavaScript (Node.js 18.16.1)", localRunner: "javascript", matchTerms: ["JavaScript", "Node.js"], starterCode: DEFAULT_TEMPLATES.javascript },
    { value: "typescript", label: "TypeScript 5.1", matchTerms: ["TypeScript"], starterCode: DEFAULT_TEMPLATES.typescript },
    { value: "rust", label: "Rust (rustc 1.70.0)", matchTerms: ["Rust"], starterCode: DEFAULT_TEMPLATES.rust },
    { value: "go", label: "Go (go 1.20.6)", matchTerms: ["Go"], starterCode: DEFAULT_TEMPLATES.go },
    { value: "csharp", label: "C# 11.0 (.NET 7.0.7)", matchTerms: ["C#"], starterCode: DEFAULT_TEMPLATES.csharp },
    { value: "c", label: "C (gcc 12.2.0)", localRunner: "c", matchTerms: ["C (gcc"], starterCode: DEFAULT_TEMPLATES.c },
    { value: "kotlin", label: "Kotlin 1.8.20", matchTerms: ["Kotlin"], starterCode: DEFAULT_TEMPLATES.kotlin },
    { value: "ruby", label: "Ruby 3.2.2", matchTerms: ["Ruby"], starterCode: DEFAULT_TEMPLATES.ruby },
  ],
};

export function getLanguagesForPlatform(platform?: string): JudgeLanguageOption[] {
  const key = (platform || "").toLowerCase();
  return JUDGE_LANGUAGES[key] || JUDGE_LANGUAGES.codeforces;
}
