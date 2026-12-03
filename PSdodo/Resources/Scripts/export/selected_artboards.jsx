#target photoshop
// 导出选中画板/图层（ExtendScript 兼容版，对齐 selected_artboards.psjs）
// 尊重当前选择并调用原生 exportSelectionAsFileTypePressed，由宿主 ExportFileWatcher 确认后台写入完成。
// 占位符: {{EXPORT_PATH}} {{FORMAT}} {{QUALITY}} {{RENAME}}
function exportSelectedArtboards() {
    var exportPath = '{{EXPORT_PATH}}';
    var format = '{{FORMAT}}'.toLowerCase();
    var quality = {{QUALITY}};
    if (format === 'png') quality = 32;
    try {
        if (app.documents.length === 0) {
            return '{"success":false,"count":0,"error":"没有打开的文档"}';
        }
        var doc = app.activeDocument;
        var sourceDocument = psxGetExportSource(doc);

        // 收集文档所有图层按 ID 索引，用于安全名称检查和画板数量统计
        var layerById = {};
        function indexLayers(items) {
            for (var i = 0; i < items.length; i++) {
                var item = items[i];
                layerById[item.id] = item;
                if (item.typename === 'LayerSet' && item.layers && item.layers.length > 0) {
                    indexLayers(item.layers);
                }
            }
        }
        indexLayers(doc.layers);

        var selectedIds = psxGetSelectedLayerIds();
        var selectedLayers = [];
        for (var s = 0; s < selectedIds.length; s++) {
            if (layerById[selectedIds[s]]) {
                selectedLayers.push(layerById[selectedIds[s]]);
            }
        }
        if (selectedLayers.length === 0) {
            return '{"success":false,"count":0,"error":"请先在 Photoshop 中选择要导出的画板或图层"}';
        }

        psxCheckNativeNames(doc, selectedLayers);

        var allArtboards = true;
        for (var k = 0; k < selectedLayers.length; k++) {
            if (!psxIsArtboardLayerId(selectedLayers[k].id)) {
                allArtboards = false;
                break;
            }
        }
        var expectedFileCount = allArtboards ? selectedLayers.length : 0;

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
        executeAction(stringIDToTypeID('exportSelectionAsFileTypePressed'), d, DialogModes.NO);

        return '{"success":true,"backgroundExport":true,"expectedFileCount":' + expectedFileCount +
            ',"sourceDocument":' + psxSerializeSourceDoc(sourceDocument) + '}';
    } catch (e) {
        return '{"success":false,"count":0,"error":' + psxJsonStr(String(e)) + '}';
    }
}
__psx_result = exportSelectedArtboards();
