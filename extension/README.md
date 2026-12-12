# StackFlow Judge Bridge Extension

This Chrome/Edge (Manifest V3) extension connects your local StackFlow workspace (`http://localhost:5173`) to your browser's own authenticated sessions on **LeetCode**, **Codeforces**, **CSES**, and **AtCoder**.

## Install Unpacked (Chrome / Edge)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this `extension/` folder (`d:\New folder\codeorbit\extension`).
4. Reload your StackFlow tab (`http://localhost:5173`).

## What It Does

- **Real Judge Login Check**: Checks whether you are signed in to LeetCode, Codeforces, CSES, or AtCoder using your browser's own session cookies.
- **Open & Pre-fill Submit**: When you click **Test & Submit** in StackFlow, verifies your login on the corresponding judge (opening the login page if you are signed out), opens the judge submit page, and pre-fills/copies your code for submission.
