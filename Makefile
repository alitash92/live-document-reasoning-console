.PHONY: install demo typecheck test serve build screenshot clean

install:
	npm install

demo:
	npm run demo

typecheck:
	npm run typecheck

test:
	npm test

build:
	npm run build

serve:
	npm run serve

# Generates the README screenshots with headless Chrome (server must be running).
# ?screenshot=1 freezes the trace at its most photogenic frame (Judge + Repair active).
CHROME = /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
screenshot:
	"$(CHROME)" --headless --disable-gpu --hide-scrollbars --window-size=1600,1000 \
		--virtual-time-budget=12000 --screenshot=screenshots/console.png "http://localhost:4820/?screenshot=1"
	"$(CHROME)" --headless --disable-gpu --hide-scrollbars --window-size=1600,1000 \
		--virtual-time-budget=12000 --screenshot=screenshots/repair-detail.png "http://localhost:4820/?screenshot=1&focus=repair"

clean:
	rm -rf node_modules apps/web/dist out
