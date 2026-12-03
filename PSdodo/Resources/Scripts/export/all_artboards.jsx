#target photoshop
// 导出全部画板（ExtendScript 兼容版，对齐 all_artboards.psjs）
// 提交原生 exportDocumentAsFileTypePressed，由宿主 ExportFileWatcher 确认全部后台文件写入完成。
// 占位符: {{EXPORT_PATH}} {{FORMAT}} {{QUALITY}} {{RENAME}}
function exportAllArtboards() {
    var exportPath = '{{EXPORT_PATH}}';
    var format = '{{FORMAT}}'.toLowerCase();
    var quality = {{QUALITY}};
    try {
        if (app.documents.length === 0) {
            return '{"success":false,"count":0,"error":"没有打开的文档"}';
        }
        var doc = app.activeDocument;
        var topLayers = [];
        for (var i = 0; i < doc.layers.length; i++) {
            topLayers.push(doc.layers[i]);
        }
        psxCheckNativeNames(doc, topLayers);
        var sourceDocument = psxGetExportSource(doc);

        var abCount = 0;
        for (var j = 0; j < topLayers.length; j++) {
            if (psxIsArtboardLayerId(topLayers[j].id)) {
                abCount++;
            }
        }
        if (abCount === 0) {
            return '{"success":false,"count":0,"error":"当前文档没有可导出的画板"}';
        }

        var d = new ActionDescriptor();
        var r = new ActionReference();
        r.putEnumerated(stringIDToTypeID('layer'), stringIDToTypeID('ordinal'), stringIDToTypeID('targetEnum'));
        d.putReference(stringIDToTypeID('null'), r);
        d.putString(stringIDToTypeID('fileType'), format);
        d.putInteger(stringIDToTypeID('quality'), quality);
        d.putInteger(stringIDToTypeID('metadata'), 0);
        d.putString(stringIDToTypeID('destFolder'), exportPath);
        d.putBoolean(stringIDToTypeID('sRGB'), true);
        d.putBoolean(stringIDToTypeID('openWindow'), false);
        executeAction(stringIDToTypeID('exportDocumentAsFileTypePressed'), d, DialogModes.NO);

        return '{"success":true,"backgroundExport":true,"expectedFileCount":' + abCount +
            ',"sourceDocument":' + psxSerializeSourceDoc(sourceDocument) + '}';
    } catch (e) {
        return '{"success":false,"count":0,"error":' + psxJsonStr(String(e)) + '}';
    }
}
__psx_result = exportAllArtboards();
