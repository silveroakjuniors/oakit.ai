@echo off
cd /d "d:\Silveroak Juniors Enquiry\SOJ Curriculum\oakit"
git add apps\frontend\src\app\vendor\page.tsx
git commit -m "fix(vendor-notifs): load seen from localStorage client-side, show badge+toast on fresh items, 15s poll, 8s toast auto-dismiss"
git push origin main
echo DONE
