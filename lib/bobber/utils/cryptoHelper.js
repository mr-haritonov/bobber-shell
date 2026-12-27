
//import cryptoHelper from '/lib/bobber/utils/cryptoHelper.js';

"use strict";

let cryptoHelper = {

	randomUUID() {

		let cryptoObj = typeof crypto !== 'undefined' ? crypto : null;

		if( cryptoObj?.randomUUID ){

			return cryptoObj.randomUUID();

		}

		if( cryptoObj?.getRandomValues ){

			return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c =>
				(c ^ cryptoObj.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
			);

		}

		return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {

			let r = Math.random() * 16 | 0;

			let v = c === 'x' ? r : (r & 0x3 | 0x8);

			return v.toString(16);

		});

	},


	generateBrowserUUID(){ // На подумать / получение уникального идентификатора устройства + браузер это часть касаемая браузера

		// 1. Создаем невидимый холст Canvas
		let canvas = document.createElement('canvas');
		let ctx = canvas.getContext('2d');
		canvas.width = 250;
		canvas.height = 50;

		// Рисуем хитрую тестовую графику (текст, градиенты, наложения)
		ctx.textBaseline = "top";
		ctx.font = "16px 'Arial', 'Noto Sans', 'Segoe UI', sans-serif";
		ctx.textBaseline = "alphabetic";

		// Градиент для усложнения рендеринга пикселей
		let gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
		gradient.addColorStop(0, '#f60');
		gradient.addColorStop(1, '#069');
		ctx.fillStyle = gradient;
		ctx.fillRect(10, 5, 230, 40);

		// Пишем полупрозрачный пересекающийся текст (разные браузеры сглаживают пиксели на стыках по-разному)
		ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
		ctx.fillText("p2pBrowserUniqueFingerprint_2026!?", 15, 30);
		ctx.fillStyle = "rgba(0, 255, 0, 0.5)";
		ctx.fillText("p2pBrowserUniqueFingerprint_2026!?", 17, 32);

		// Получаем сырую строку данных Canvas в base64
		let canvasData = canvas.toDataURL();

		// 2. Алгоритм хэширования строки на чистом JS (cyrb128)
		let h1 = 1779033703, h2 = 3024733165, h3 = 3362453663, h4 = 502493819;
		for (let i = 0, k; i < canvasData.length; i++) {
			k = canvasData.charCodeAt(i);
			h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
			h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
			h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
			h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
		}

		h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
		h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
		h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
		h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);

		let hashParts = [(h1^h2^h3^h4)>>>0, (h2^h1)>>>0, (h3^h1)>>>0, (h4^h1)>>>0];
		let hashBytes = new Uint8Array(16);

		for(let i = 0; i < 4; i++) {
			hashBytes[i*4] = (hashParts[i] >>> 24) & 0xff;
			hashBytes[i*4+1] = (hashParts[i] >>> 16) & 0xff;
			hashBytes[i*4+2] = (hashParts[i] >>> 8) & 0xff;
			hashBytes[i*4+3] = hashParts[i] & 0xff;
		}

		// 3. Форматируем по спецификации UUID v4 (выставляем биты версии на нужных индексах)
		hashBytes[6] = (hashBytes[6] & 0x0f) | 0x40; // Версия 4
		hashBytes[8] = (hashBytes[8] & 0x3f) | 0x80; // Вариант RFC4122

		// 4. Переводим байты в строку UUID
		let hex = Array.from(hashBytes, x => x.toString(16).padStart(2, '0'));

		return [
			hex.slice(0, 4).join(''),
			hex.slice(4, 6).join(''),
			hex.slice(6, 8).join(''),
			hex.slice(8, 10).join(''),
			hex.slice(10, 16).join('')
		].join('-');

	}

};








export default cryptoHelper;
