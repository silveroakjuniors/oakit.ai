@echo off
cd /d "d:\Silveroak Juniors Enquiry\SOJ Curriculum\oakit"

echo === Checking current state ===
git log --oneline -5

echo === Adding all changes ===
git add -A

echo === Committing ===
git commit -m "fix(vendors): TSX parse + action description DB column + vendor notifications + pw-link-preview"

echo === Pushing monorepo ===
git push origin main

echo === Syncing ai-service ===
copy "apps\api-gateway\src\routes\franchise\meetings.ts" "apps\ai-service\api-gateway\src\routes\franchise\meetings.ts" /Y
copy "apps\api-gateway\src\routes\franchise\vendors.ts" "apps\ai-service\api-gateway\src\routes\franchise\vendors.ts" /Y
copy "apps\api-gateway\src\lib\mailer.ts" "apps\ai-service\api-gateway\src\lib\mailer.ts" /Y
copy "apps\api-gateway\src\routes\partner\vendorPortal.ts" "apps\ai-service\api-gateway\src\routes\partner\vendorPortal.ts" /Y

cd /d "d:\Silveroak Juniors Enquiry\SOJ Curriculum\oakit\apps\ai-service"
git add -A
git commit -m "sync: TSX fix + action description + vendor notifications + pw-link endpoints"
git push origin main

echo === DONE ===
pause
