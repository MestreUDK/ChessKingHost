'use strict';
const QRCode=require('../vendor/qr/QRCode');
const levels=require('../vendor/qr/QRCode/QRErrorCorrectLevel');
function matrix(url){
 const qr=new QRCode(-1,levels.M);qr.addData(url);qr.make();
 return Array.from({length:qr.getModuleCount()},(_,y)=>Array.from({length:qr.getModuleCount()},(_,x)=>qr.isDark(y,x)?'1':'0').join(''));
}
module.exports={matrix};
