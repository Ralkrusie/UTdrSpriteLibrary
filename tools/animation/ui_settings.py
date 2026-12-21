"""Read and validate the desktop UI's preferences independently of HTTP routing."""
from encoder import settings


def read_settings(prefs):
    return {
        'output_dir': prefs.output_dir,
        'output_locations': prefs.output_locations,
        'presets': prefs.get('presets', []),
        'card_width': prefs.get('card_width', 230),
        'game_fps_enabled': prefs.get('game_fps_enabled', False),
        'view_options': prefs.get('view_options', {}),
    }


def normalized(value, *, detail=False):
    if not isinstance(value, dict) or 'format' not in value:
        raise ValueError('Invalid export settings')
    # Detail distinguishes a single PNG from a sequence. Both go to the PNG encoder.
    fmt = value['format']
    encoder_format = 'png' if detail and fmt == 'png-all' else fmt
    scale, fps, _, _ = settings({}, dict(value, format=encoder_format))
    return dict(value, scale=scale, fps=fps)


def update_settings(prefs, body):
    changes = {}
    if 'game_fps_enabled' in body:
        if type(body['game_fps_enabled']) is not bool:
            raise ValueError('游戏原速推荐设置无效')
        changes['game_fps_enabled'] = body['game_fps_enabled']
    if 'view_options' in body:
        views = body['view_options']
        if not isinstance(views, dict) or set(views) - {'batch', 'detail'}:
            raise ValueError('Invalid view settings')
        options = {key: normalized(value, detail=key == 'detail') for key, value in views.items()}
        changes['view_options'] = prefs.get('view_options', {}) | options
    if 'card_width' in body:
        width = body['card_width']
        if type(width) is not int or not 180 <= width <= 360:
            raise ValueError('卡片宽度范围为 180–360 px')
        changes['card_width'] = width
    if 'presets' in body:
        presets = body['presets']
        if not isinstance(presets, list) or len(presets) > 200:
            raise ValueError('预设数量无效')
        changes['presets'] = [normalized(item) for item in presets]
        for preset in changes['presets']:
            if not isinstance(preset.get('id'), str) or not str(preset.get('name', '')).strip():
                raise ValueError('预设名称无效')
    if 'output_location' in body:
        changes['output_locations'] = prefs.edit_location(body['output_location'])
    if 'output_dir' in body:
        prefs.set_output(body['output_dir'], saved=body.get('use_saved_output') is True)
    for key, value in changes.items():
        prefs.set(key, value)
    return read_settings(prefs)
